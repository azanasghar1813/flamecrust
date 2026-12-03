import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check, ChevronRight, Plus } from 'lucide-react';

interface DealConfigurationModalProps {
  isOpen: boolean;
  onClose: () => void;
  deal: any;
  onConfirm: (configuredDeal: any) => void;
  availableProducts: any[];
}

const PIZZA_CATEGORY_ORDER = [
  'Traditional Touch',
  'Pizza Delights',
  'Signature Collection',
  'The Special Edition',
];

export function DealConfigurationModal({ isOpen, onClose, deal, onConfirm, availableProducts }: DealConfigurationModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [selections, setSelections] = useState<Record<string, any[]>>({});
  const [keyboardIndex, setKeyboardIndex] = useState(0);
  const [activePizzaCategory, setActivePizzaCategory] = useState<string>('Traditional Touch');
  const [extraChargeInput, setExtraChargeInput] = useState<string>('');

  useEffect(() => {
    if (isOpen && deal) {
      setCurrentStep(0);
      setSelections({});
      setKeyboardIndex(0);
      setActivePizzaCategory('Traditional Touch');
      setExtraChargeInput('');
      // Explicitly blur any focused element (like search input) so window keyboard events work
      (document.activeElement as HTMLElement)?.blur();
    }
  }, [isOpen, deal]);

  const { configurableComponents, autoComponents } = useMemo(() => {
    if (!deal || !deal.components) return { configurableComponents: [], autoComponents: [] };
    const conf: any[] = [];
    const auto: any[] = [];

    for (const comp of deal.components) {
      let allowedProducts = availableProducts;
      if (comp.component_type === 'FIXED_PRODUCT') {
        const p = availableProducts.find(prod => prod.id === comp.product_id);
        allowedProducts = p ? [p] : [];
      } else {
        if (comp.target_category_id) {
          allowedProducts = allowedProducts.filter(p => p.category_id === comp.target_category_id);
        }
        if (comp.allowed_product_ids) {
          const ids = comp.allowed_product_ids.split(',');
          allowedProducts = allowedProducts.filter(p => ids.includes(p.id));
        }
      }

      const isPizza = comp.name?.toLowerCase().includes('pizza');

      if (isPizza && (allowedProducts.length > 1 || (allowedProducts.length === 1 && allowedProducts[0].variants?.length > 0 && !comp.target_variant_name))) {
        conf.push(comp);
      } else {
        const p = allowedProducts.length === 1 ? allowedProducts[0] : {
          id: 'dummy-' + comp.id,
          name: comp.name,
          product_name_snapshot: comp.name,
          variant_snapshot: comp.target_variant_name || '',
          is_dummy: true,
          price: 0
        };
        auto.push({
          component_id: comp.id,
          product_id: p.id,
          product_name_snapshot: p.name || p.product_name_snapshot,
          variant_snapshot: comp.target_variant_name || p.variant_snapshot || null,
          price_adjustment: comp.price_adjustment || 0,
          quantity: comp.quantity || 1,
          is_dummy: !!p.is_dummy
        });
      }
    }
    return { configurableComponents: conf, autoComponents: auto };
  }, [deal, availableProducts]);

  const components = configurableComponents;
  const safeStep = currentStep < components.length ? currentStep : 0;
  const currentComponent = components[safeStep];
  const isPizzaStep = !!currentComponent?.name?.toLowerCase().includes('pizza');

  useEffect(() => {
    setKeyboardIndex(0);
  }, [safeStep, activePizzaCategory, isOpen]);

  // All pizza categories & flavours for Pizza steps
  const pizzaCategories = useMemo(() => {
    const pizzaProds = availableProducts.filter(p => {
      const cat = String(p.category || '').toLowerCase();
      return (
        PIZZA_CATEGORY_ORDER.some(c => c.toLowerCase() === cat) ||
        cat.includes('pizza') ||
        cat.includes('touch') ||
        cat.includes('signature')
      );
    });
    const uniqueCats = Array.from(new Set(pizzaProds.map(p => String(p.category || '').trim()).filter(Boolean)));
    uniqueCats.sort((a, b) => {
      const ia = PIZZA_CATEGORY_ORDER.indexOf(a);
      const ib = PIZZA_CATEGORY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return uniqueCats;
  }, [availableProducts]);

  useEffect(() => {
    if (isPizzaStep && pizzaCategories.length > 0 && !pizzaCategories.includes(activePizzaCategory)) {
      setActivePizzaCategory(pizzaCategories[0]);
    }
  }, [isPizzaStep, pizzaCategories, activePizzaCategory]);

  // Derive which products are allowed for this step
  const allowedProducts = useMemo(() => {
    if (!currentComponent) return [];

    // Fixed product case
    if (currentComponent.component_type === 'FIXED_PRODUCT') {
      const p = availableProducts.find(prod => prod.id === currentComponent.product_id);
      return p ? [p] : [];
    }

    // Pizza step: show all flavours from the selected Pizza Category tab
    if (isPizzaStep && pizzaCategories.length > 0) {
      const targetCat = pizzaCategories.includes(activePizzaCategory) ? activePizzaCategory : pizzaCategories[0];
      return availableProducts.filter(p => String(p.category || '').trim() === targetCat);
    }

    // Category Choice Case
    let filtered = availableProducts;
    if (currentComponent.target_category_id) {
      filtered = filtered.filter(p => p.category_id === currentComponent.target_category_id);
    }
    if (currentComponent.allowed_product_ids) {
      const ids = currentComponent.allowed_product_ids.split(',');
      filtered = filtered.filter(p => ids.includes(p.id));
    }

    if (filtered.length === 0 && currentComponent.name) {
      const compName = currentComponent.name.toLowerCase();
      if (compName.includes('pizza')) {
        filtered = availableProducts.filter(p => p.category?.toLowerCase().includes('pizza'));
      } else if (compName.includes('burger')) {
        filtered = availableProducts.filter(p => p.category?.toLowerCase().includes('burger'));
      } else if (compName.includes('drink') || compName.includes('beverage')) {
        filtered = availableProducts.filter(p => p.category?.toLowerCase().includes('drink') || p.category?.toLowerCase().includes('beverage'));
      }
    }

    return filtered;
  }, [currentComponent, availableProducts, isPizzaStep, pizzaCategories, activePizzaCategory]);

  const currentSelection = currentComponent ? (selections[currentComponent.id] || []) : [];
  const itemsRemaining = currentComponent ? Math.max(0, (currentComponent.quantity || 1) - currentSelection.length) : 0;
  const extraCharge = Math.max(0, Number(extraChargeInput) || 0);

  const [selectingVariantProduct, setSelectingVariantProduct] = useState<{ product: any, fillQuantity: boolean } | null>(null);

  const handleSelect = (product: any, fillQuantity = false, selectedVariantName?: string) => {
    if (!currentComponent) return;

    if (product.variants && product.variants.length > 0 && !currentComponent.target_variant_name && !selectedVariantName) {
      setSelectingVariantProduct({ product, fillQuantity });
      return;
    }

    const productToStore = {
      ...product,
      selected_variant_name: selectedVariantName || product.selected_variant_name || null
    };

    setSelections(prev => {
      const current = prev[currentComponent.id] || [];
      const remaining = (currentComponent.quantity || 1) - current.length;
      if (remaining > 0) {
        const added = fillQuantity ? Array(remaining).fill(productToStore) : [productToStore];
        return { ...prev, [currentComponent.id]: [...current, ...added] };
      }
      return prev;
    });
  };

  const handleRemove = (index: number) => {
    if (!currentComponent) return;
    setSelections(prev => {
      const current = [...(prev[currentComponent.id] || [])];
      current.splice(index, 1);
      return { ...prev, [currentComponent.id]: current };
    });
  };

  const handleNext = () => {
    if (safeStep < components.length - 1) {
      setCurrentStep(safeStep + 1);
    } else {
      const combo_components: any[] = [];
      for (const comp of components) {
        const picked = selections[comp.id] || [];
        const grouped = picked.reduce((acc: any, p: any) => {
          const variantToUse = p.selected_variant_name || comp.target_variant_name || '';
          const key = p.id + '_' + variantToUse;
          if (!acc[key]) {
            acc[key] = {
              component_id: comp.id,
              product_id: p.id,
              product_name_snapshot: p.name,
              variant_snapshot: variantToUse || null,
              price_adjustment: comp.price_adjustment || 0,
              quantity: 0,
              is_dummy: !!p.is_dummy
            };
          }
          acc[key].quantity += 1;
          return acc;
        }, {});

        combo_components.push(...Object.values(grouped));
      }

      combo_components.push(...autoComponents);

      // Apply manual extra charge on the first component so backend & receipt compute exact total
      if (extraCharge > 0 && combo_components.length > 0) {
        combo_components[0] = {
          ...combo_components[0],
          price_adjustment: (Number(combo_components[0].price_adjustment) || 0) + extraCharge,
        };
      }

      const finalDealPrice = (Number(deal.price) || 0) + extraCharge;
      onConfirm({ ...deal, price: finalDealPrice, combo_components });
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || t?.tagName === 'SELECT' || !!t?.isContentEditable;
      if (typing && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }

      const cols = window.innerWidth >= 768 ? 3 : 2;
      const itemsCount = allowedProducts.length;

      if (itemsCount > 0 && itemsRemaining > 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setKeyboardIndex(prev => (prev + 1) % itemsCount);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setKeyboardIndex(prev => (prev - 1 + itemsCount) % itemsCount);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          setKeyboardIndex(prev => Math.min(prev + cols, itemsCount - 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setKeyboardIndex(prev => Math.max(prev - cols, 0));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (allowedProducts[keyboardIndex]) {
            handleSelect(allowedProducts[keyboardIndex], true);
          }
        }
      } else {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (itemsRemaining === 0) {
            handleNext();
          } else if (allowedProducts.length === 0 && currentComponent) {
            handleSelect({
              id: 'dummy-' + currentComponent.id,
              name: currentComponent.name,
              product_name_snapshot: currentComponent.name,
              variant_snapshot: currentComponent.target_variant_name || '',
              is_dummy: true,
              price: 0
            }, true);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, allowedProducts, keyboardIndex, itemsRemaining, onClose, currentComponent, safeStep, extraCharge]);

  if (!isOpen || !deal) return null;

  if (components.length === 0 || !currentComponent) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
        <div className="bg-card w-full max-w-md rounded-2xl p-6 text-center shadow-2xl border border-border">
          <h2 className="text-xl font-bold mb-4">Error</h2>
          <p>This deal has no configured components.</p>
          <button onClick={onClose} className="mt-6 w-full py-3 bg-secondary text-foreground font-bold rounded-xl">Close</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-card w-full max-w-3xl rounded-3xl overflow-hidden shadow-2xl border border-border flex flex-col max-h-[90vh]"
      >
        <div className="p-6 bg-secondary/30 border-b border-border flex justify-between items-center relative">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-2xl font-black text-foreground">{deal.name}</h2>
              <span className="px-3 py-1 rounded-full bg-orange-500/15 text-orange-500 text-xs font-black">
                Rs. {((Number(deal.price) || 0) + extraCharge).toLocaleString()}
              </span>
            </div>
            <p className="text-muted-foreground mt-1 font-medium text-sm">
              Step {safeStep + 1} of {components.length}
              {deal.description ? ` · ${deal.description}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-3 hover:bg-white/10 rounded-full transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-background custom-scrollbar">
          <div className="mb-5">
            <h3 className="text-xl font-bold mb-1">
              {currentComponent.name || 'Select Item'}
              {currentComponent.target_variant_name && (
                <span className="ml-2 text-sm text-orange-500 font-semibold uppercase tracking-wider">
                  ({currentComponent.target_variant_name})
                </span>
              )}
            </h3>
            <p className="text-muted-foreground">Please select {currentComponent.quantity} item{currentComponent.quantity > 1 ? 's' : ''}.</p>
          </div>

          {/* Current Selection Visualizer */}
          <div className="mb-6 grid grid-cols-2 md:grid-cols-4 gap-3">
            {Array.from({ length: currentComponent.quantity || 1 }).map((_, idx) => {
              const selectedItem = currentSelection[idx];
              return (
                <div
                  key={idx}
                  className={`border-2 rounded-xl h-20 flex flex-col items-center justify-center p-2.5 text-center transition-colors ${selectedItem ? 'border-orange-500 bg-orange-500/10 cursor-pointer' : 'border-dashed border-border bg-secondary/50'}`}
                  onClick={() => selectedItem && handleRemove(idx)}
                  title={selectedItem ? 'Click to remove' : undefined}
                >
                  {selectedItem ? (
                    <>
                      <span className="font-bold text-sm line-clamp-2">{selectedItem.name}</span>
                      {selectedItem.category && (
                        <span className="text-[10px] text-orange-500 font-bold mt-0.5">{selectedItem.category}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground font-semibold text-sm">Empty</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pizza Category Tabs */}
          {isPizzaStep && pizzaCategories.length > 0 && (
            <div className="mb-5">
              <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground mb-2">
                Pizza Categories
              </p>
              <div className="flex flex-wrap gap-2 p-1.5 bg-secondary/60 border border-border rounded-2xl">
                {pizzaCategories.map((catName) => {
                  const isActive = activePizzaCategory === catName;
                  return (
                    <button
                      key={catName}
                      type="button"
                      onClick={() => setActivePizzaCategory(catName)}
                      className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-black transition-all ${
                        isActive
                          ? 'bg-orange-500 text-white shadow-sm'
                          : 'text-muted-foreground hover:bg-background hover:text-foreground'
                      }`}
                    >
                      {catName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Options */}
          {itemsRemaining > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {allowedProducts.map((prod, idx) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleSelect(prod, false)}
                  className={`p-4 rounded-2xl border bg-card transition-all text-left flex items-center justify-between group active:scale-95 ${idx === keyboardIndex ? 'border-orange-500 ring-4 ring-orange-500/20' : 'border-border hover:border-orange-500'}`}
                >
                  <span className="font-bold">{prod.name}</span>
                  <Plus className={`w-5 h-5 shrink-0 transition-colors ${idx === keyboardIndex ? 'text-orange-500' : 'text-muted-foreground group-hover:text-orange-500'}`} />
                </button>
              ))}
            </div>
          )}

          {itemsRemaining > 0 && allowedProducts.length === 0 && (
            <div className="p-8 text-center text-muted-foreground border-2 border-dashed border-border rounded-xl">
              <p className="mb-4">No options available for this component. You can add it as is.</p>
              <button
                type="button"
                onClick={() => handleSelect({
                  id: 'dummy-' + currentComponent.id,
                  name: currentComponent.name,
                  product_name_snapshot: currentComponent.name,
                  variant_snapshot: currentComponent.target_variant_name || '',
                  is_dummy: true,
                  price: 0
                }, true)}
                className="px-6 py-3 bg-primary text-primary-foreground font-bold rounded-xl"
              >
                Add As Is
              </button>
            </div>
          )}
        </div>

        {/* Footer with Manual Extra Charges Box */}
        <div className="p-5 bg-card border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="deal-extra-charge" className="text-xs font-black uppercase tracking-wider text-muted-foreground whitespace-nowrap">
              Extra Charges (Rs.)
            </label>
            <input
              id="deal-extra-charge"
              type="number"
              min="0"
              step="1"
              placeholder="0"
              value={extraChargeInput}
              onChange={(e) => setExtraChargeInput(e.target.value)}
              className="w-28 h-11 px-3 rounded-xl bg-secondary border border-border focus:border-orange-500 focus:outline-none font-black text-base text-foreground"
            />
            {extraCharge > 0 && (
              <span className="text-xs font-black text-orange-500 whitespace-nowrap">
                +Rs. {extraCharge.toLocaleString()}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl font-bold text-muted-foreground hover:bg-secondary transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={itemsRemaining > 0}
              onClick={handleNext}
              className={`px-8 py-3 rounded-xl font-black uppercase tracking-wider transition-all flex items-center gap-2
                ${itemsRemaining > 0 ? 'bg-secondary text-muted-foreground cursor-not-allowed' : 'bg-orange-500 text-white shadow-[0_0_20px_rgba(249,115,22,0.4)] hover:bg-orange-600'}`}
            >
              {safeStep < components.length - 1 ? (
                <>Next Step <ChevronRight className="w-5 h-5" /></>
              ) : (
                <>Add Deal <Check className="w-5 h-5" /></>
              )}
            </button>
          </div>
        </div>

        {/* Variant Selection Overlay */}
        <AnimatePresence>
          {selectingVariantProduct && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="absolute inset-0 z-50 bg-card rounded-3xl flex flex-col p-6 overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6 border-b border-border pb-4">
                <h2 className="text-2xl font-black text-foreground">Select {selectingVariantProduct.product.name} Variant</h2>
                <button onClick={() => setSelectingVariantProduct(null)} className="p-3 hover:bg-secondary rounded-full transition-colors">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {selectingVariantProduct.product.variants.filter((v: any, i: number, arr: any[]) => {
                  const name = String(v.name || '').trim().toLowerCase();
                  if (!name) return false;
                  return arr.findIndex((x: any) => String(x.name || '').trim().toLowerCase() === name) === i;
                }).map((v: any) => (
                  <button
                    key={v.id}
                    onClick={() => {
                      handleSelect(selectingVariantProduct.product, selectingVariantProduct.fillQuantity, v.name);
                      setSelectingVariantProduct(null);
                    }}
                    className="p-6 bg-secondary hover:bg-orange-500/20 hover:text-orange-500 hover:border-orange-500 border border-transparent rounded-2xl font-bold text-center transition-all"
                  >
                    <div className="text-xl mb-2">{v.name}</div>
                    <div className="text-sm opacity-70">Base Price: Rs {v.price}</div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
