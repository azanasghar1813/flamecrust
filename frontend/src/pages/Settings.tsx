import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { 
  Printer as PrinterIcon, Building2, Save, Trash2, Plus, Minus, Monitor, RotateCcw, Server, Edit2, X, RefreshCw, Shield
} from "lucide-react"
import { useAuthStore, hasPermission } from "../store/authStore"
import { useSettingsStore } from "../store/settingsStore"
import { configApi } from "../api/configApi"
import { apiClient } from "../api/client"
import { wipeOutHistory } from "../api/historyApi"
import type { BusinessProfile, FinanceConfig, Printer, OrderConfig, SyncConfig } from "../api/configApi"



export default function Settings() {
  const { user: currentUser } = useAuthStore()
  const { uiZoom, setUiZoom } = useSettingsStore()
  const [activeTab, setActiveTab] = useState("Printers")
  
  // States
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)

  const [waiterUrls, setWaiterUrls] = useState<string[]>([])

  // Form Data
  const [orderConfig, setOrderConfig] = useState<OrderConfig>({
    order_number_reset_daily: "true"
  })



  // Printers Data
  const [printers, setPrinters] = useState<Printer[]>([])
  const [discoveredPrinters, setDiscoveredPrinters] = useState<any[]>([])
  
  // Printer Drawer State
  const [isPrinterDrawerOpen, setIsPrinterDrawerOpen] = useState(false)
  const [editingPrinter, setEditingPrinter] = useState<Printer | null>(null)
  const [printerFormData, setPrinterFormData] = useState<Omit<Printer, 'id'>>({
    name: "",
    type: "RECEIPT",
    driver_type: "ESCPOS_LAN",
    connection_string: "",
    ipAddress: "",
    port: 9100,
    paperWidth: 80,
    isActive: true
  })

  useEffect(() => {
    fetchConfig()
  }, [])

  const fetchConfig = async () => {
    setIsLoading(true)
    try {
      const res: any = await configApi.getAllConfig()
      const data = res?.data?.data || res?.data || res
      if (!data) return
      
      if (data?.business?.order) setOrderConfig(data.business.order)

      if (data?.printers) setPrinters(data.printers)
      try {
        const health: any = await apiClient.get('/health')
        setWaiterUrls(health?.waiter_urls || health?.data?.waiter_urls || [])
      } catch { /* ignore */ }
    } catch (e) {
      console.error("Failed to load config", e)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    try {
      if (activeTab === "Data Management") {
        await configApi.updateOrderConfig(orderConfig)

      }
      setIsSaved(true)
      setTimeout(() => setIsSaved(false), 2000)
    } catch (e) {
      console.error("Failed to save", e)
      alert("Failed to save settings")
    } finally {
      setIsSaving(false)
    }
  }

  const handlePrinterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    try {
      if (editingPrinter) {
        await configApi.updatePrinter(editingPrinter.id, printerFormData)
      } else {
        await configApi.createPrinter(printerFormData)
      }
      setIsPrinterDrawerOpen(false)
      fetchConfig() // Reload printers
    } catch (e) {
      console.error("Failed to save printer", e)
      alert("Failed to save printer")
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeletePrinter = async (id: string) => {
    if (!confirm("Are you sure you want to delete this printer?")) return
    try {
      await configApi.deletePrinter(id)
      fetchConfig()
    } catch (e) {
      console.error("Failed to delete printer", e)
      alert("Failed to delete printer")
    }
  }

  const openAddPrinter = async () => {
    setEditingPrinter(null)
    setPrinterFormData({
      name: "",
      type: "RECEIPT",
      driver_type: "ESCPOS_LAN",
      connection_string: "",
      ipAddress: "",
      port: 9100,
      paperWidth: 80,
      isActive: true
    })
    setIsPrinterDrawerOpen(true)
    try {
      const res = await configApi.discoverPrinters()
      setDiscoveredPrinters(res.data?.data || [])
    } catch (e) { console.error(e) }
  }

  const openEditPrinter = async (p: Printer) => {
    setEditingPrinter(p)
    setPrinterFormData({
      name: p.name,
      type: p.type,
      driver_type: p.driver_type || "ESCPOS_LAN",
      connection_string: p.connection_string || "",
      ipAddress: p.ipAddress || "",
      port: p.port || 9100,
      paperWidth: p.paperWidth || 80,
      isActive: p.isActive !== false
    })
    setIsPrinterDrawerOpen(true)
    try {
      const res = await configApi.discoverPrinters()
      setDiscoveredPrinters(res.data?.data || [])
    } catch (e) { console.error(e) }
  }

  const tabsList = [
    { name: "Printers", icon: PrinterIcon },
    { name: "Display", icon: Monitor },
    { name: "Data Management", icon: Trash2 }
  ]

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center min-h-[calc(100vh-100px)]">
        <RefreshCw className="w-8 h-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto text-foreground pb-12">
      
      {/* Header */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between p-6 bg-card border border-border rounded-3xl gap-4 shadow-sm">
        <div>
          <h1 className="text-xl md:text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            System Settings
            <span className="text-[10px] bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded-full font-black uppercase tracking-wider">Configuration</span>
          </h1>
          <p className="text-xs text-muted-foreground font-bold mt-1">
            Manage your business profile, service charges, and printer configurations.
          </p>
          {waiterUrls.length > 0 && (
            <div className="mt-3 p-3 rounded-xl bg-secondary/60 border border-border">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
                Waiter tablet link
              </p>
              {waiterUrls.map((url) => (
                <p key={url} className="text-sm font-black text-orange-500 break-all">{url}</p>
              ))}
              <p className="text-[10px] text-muted-foreground font-bold mt-1">Same Wi-Fi as this PC. Open this address in the tablet browser.</p>
            </div>
          )}
        </div>

        {activeTab !== "Printers" && (
          <button 
            onClick={handleSaveBusiness}
            disabled={isSaving}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-black transition-all shadow-md shadow-primary/20 active:scale-[0.98] ${
              isSaved ? 'bg-emerald-500 text-white shadow-emerald-500/20' : 'bg-primary text-primary-foreground hover:bg-primary/95'
            }`}
          >
            <Save className="w-4 h-4" />
            {isSaved ? "Saved Successfully" : isSaving ? "Saving..." : "Save Settings"}
          </button>
        )}
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        
        {/* Sidebar Nav */}
        <div className="md:col-span-3 space-y-2">
          {tabsList.map((tab) => (
            <button
              key={tab.name}
              onClick={() => setActiveTab(tab.name)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all ${
                activeTab === tab.name
                  ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
                  : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
              }`}
            >
              <tab.icon className={`w-5 h-5 ${activeTab === tab.name ? 'text-primary-foreground' : 'text-primary'}`} />
              {tab.name}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="md:col-span-9">
          <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
            <h2 className="text-xl font-black mb-6">{activeTab}</h2>

            <form onSubmit={handleSaveBusiness} className="space-y-6">
              <AnimatePresence mode="wait">
                
                {/* DISPLAY & ZOOM */}
                {activeTab === "Display" && (
                  <motion.div
                    key="display-zoom"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-6"
                  >
                    <div className="bg-secondary/30 p-6 rounded-2xl border border-border space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <h3 className="text-base font-black flex items-center gap-2">
                            <Monitor className="w-5 h-5 text-primary" /> Screen Zoom & Scaling
                          </h3>
                          <p className="text-sm text-muted-foreground mt-1">
                            Adjust UI size for small or large LCD screens. Applies immediately across every screen and saves automatically.
                          </p>
                        </div>
                        <span className="px-4 py-2 rounded-xl bg-background border border-border text-lg font-black font-mono shrink-0 w-fit">
                          {Math.round((uiZoom || 1) * 100)}%
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void setUiZoom((uiZoom || 1) - 0.05)}
                          disabled={(uiZoom || 1) <= 0.65}
                          className="h-11 px-5 rounded-xl bg-background border border-border hover:bg-secondary disabled:opacity-40 font-black flex items-center gap-2 transition-colors"
                        >
                          <Minus className="w-4 h-4" /> Zoom Out (-5%)
                        </button>
                        <button
                          type="button"
                          onClick={() => void setUiZoom((uiZoom || 1) + 0.05)}
                          disabled={(uiZoom || 1) >= 1.3}
                          className="h-11 px-5 rounded-xl bg-background border border-border hover:bg-secondary disabled:opacity-40 font-black flex items-center gap-2 transition-colors"
                        >
                          <Plus className="w-4 h-4" /> Zoom In (+5%)
                        </button>
                        <button
                          type="button"
                          onClick={() => void setUiZoom(1.0)}
                          className="h-11 px-5 rounded-xl bg-primary/10 text-primary border border-primary/20 hover:bg-primary hover:text-primary-foreground font-black flex items-center gap-2 transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" /> Reset (100%)
                        </button>
                      </div>

                      <div className="pt-2 border-t border-border/50">
                        <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5">Quick Presets (Recommended 80%–90% for small LCDs)</p>
                        <div className="flex flex-wrap gap-2">
                          {[0.75, 0.8, 0.85, 0.9, 1.0, 1.1].map((preset) => {
                            const active = Math.round((uiZoom || 1) * 100) === Math.round(preset * 100)
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => void setUiZoom(preset)}
                                className={`px-4 py-2 rounded-xl text-xs font-black border transition-colors ${
                                  active
                                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                    : 'bg-background border-border hover:bg-secondary text-foreground'
                                }`}
                              >
                                {Math.round(preset * 100)}%
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* DATA MANAGEMENT */}
                {activeTab === "Data Management" && (
                  <motion.div
                    key="data-management"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-8"
                  >
                    <div className="bg-secondary/30 p-6 rounded-2xl border border-border space-y-4">
                      <div>
                        <h3 className="text-base font-black">Order Number Management</h3>
                        <p className="text-sm text-muted-foreground mt-1">Configure how order numbers are generated and reset.</p>
                      </div>
                      
                      <div className="flex items-center gap-3 p-4 bg-background rounded-xl border border-border">
                        <input 
                          type="checkbox" 
                          id="resetDaily"
                          checked={String(orderConfig.order_number_reset_daily).toLowerCase() === 'true' || String(orderConfig.order_number_reset_daily) === '1'}
                          onChange={(e) => setOrderConfig({...orderConfig, order_number_reset_daily: e.target.checked ? "true" : "false"})}
                          className="w-5 h-5 rounded border-border text-primary focus:ring-primary bg-background cursor-pointer"
                        />
                        <div>
                          <label htmlFor="resetDaily" className="text-sm font-bold cursor-pointer">Reset Order Number Daily</label>
                          <p className="text-xs text-muted-foreground">If enabled, order numbers will restart from 1 at the beginning of each business day (6 AM).</p>
                        </div>
                      </div>
                    </div>

                    <div className="bg-red-500/10 p-6 md:p-8 rounded-2xl border-2 border-red-500/30 space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <h3 className="text-lg font-black text-red-500 flex items-center gap-2">
                            <Trash2 className="w-6 h-6"/> Clear Database & Speed Up
                          </h3>
                          <p className="text-sm text-red-600 dark:text-red-400 mt-1 font-medium">
                            Agar software slow ho jaye ya purana sales record delete karna ho to is button se saara heavy data (orders, sale history, logs) clear ho jayega aur software foran fast ho jayega.
                          </p>
                          <p className="text-xs text-muted-foreground mt-2 font-bold flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                            Aapke Products, Menu, Rates, Users aur Settings bilkul mehfooz rahengay.
                          </p>
                        </div>
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={async () => {
                            const confirmed = confirm(
                              "⚠️ WARNING: KYA AAP WAQAYI SAARA SALES DATA AUR ORDERS CLEAR KARNA CHAHTE HAIN?\n\n" +
                              "• Tamam purani orders aur sale history permanently delete ho jayegi.\n" +
                              "• Database clean ho kar software ki speed restore ho jayegi.\n" +
                              "• Aapke Products, Rates aur Users bilkul safe rahengay.\n\n" +
                              "Agar aap agree hain to 'OK' dabayein."
                            )
                            if (!confirmed) return

                            try {
                              setIsSaving(true)
                              const res = await wipeOutHistory()
                              alert(res.message || "Database successfully clear ho gya! Speed restore ho chuki hai.")
                              window.location.reload()
                            } catch (e: any) {
                              alert(e.response?.data?.message || "Database clear karne mein masla aaya.")
                            } finally {
                              setIsSaving(false)
                            }
                          }}
                          className="w-full sm:w-auto h-12 px-8 bg-red-600 text-white font-black text-sm rounded-xl hover:bg-red-700 active:scale-[0.98] transition-all shadow-lg shadow-red-600/30 flex items-center justify-center gap-2"
                        >
                          <Trash2 className="w-5 h-5" />
                          {isSaving ? "Clearing Database..." : "Clear Database (Speed Up)"}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* PRINTERS */}
                {activeTab === "Printers" && (
                  <motion.div
                    key="printers"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-4"
                  >
                    <div className="flex justify-end mb-4">
                      <button 
                        type="button"
                        onClick={openAddPrinter}
                        className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-xl text-sm font-black shadow-md shadow-primary/20 hover:bg-primary/95 transition-all"
                      >
                        <Plus className="w-4 h-4" /> Add Printer
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-border bg-card">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-secondary/50 text-muted-foreground text-xs uppercase font-bold">
                          <tr>
                            <th className="px-6 py-3">Printer Name</th>
                            <th className="px-6 py-3">Type</th>
                            <th className="px-6 py-3">Connection</th>
                            <th className="px-6 py-3">Status</th>
                            <th className="px-6 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {printers.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground font-bold">
                                No printers configured.
                              </td>
                            </tr>
                          ) : printers.map(p => (
                            <tr key={p.id} className="hover:bg-secondary/30 transition-colors">
                              <td className="px-6 py-4 font-black">{p.name}</td>
                              <td className="px-6 py-4 font-semibold text-muted-foreground">{p.type}</td>
                              <td className="px-6 py-4 font-mono text-muted-foreground text-xs">
                                <div className="flex flex-col">
                                  <span className="font-bold text-foreground">
                                    {p.driver_type === 'ESCPOS_LAN' ? 'LAN / Wi-Fi' :
                                     p.driver_type === 'ESCPOS_BT' ? 'Bluetooth' :
                                     p.driver_type === 'ESCPOS_USB' ? 'USB' : 'Virtual'}
                                  </span>
                                  <span>{p.connection_string || p.ipAddress || 'N/A'}</span>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${
                                  p.isActive ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'
                                }`}>
                                  {p.isActive ? 'Active' : 'Inactive'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right space-x-2">
                                <button type="button" onClick={() => openEditPrinter(p)} className="p-2 text-blue-500 hover:bg-blue-500/10 rounded-lg transition-colors">
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button type="button" onClick={() => handleDeletePrinter(p.id)} className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg transition-colors">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}



              </AnimatePresence>
            </form>
          </div>
        </div>
      </div>

      {/* Printer Drawer */}
      <AnimatePresence>
        {isPrinterDrawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPrinterDrawerOpen(false)}
              className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 h-full w-full max-w-md bg-card border-l border-border shadow-2xl z-50 flex flex-col"
            >
              <div className="h-16 flex items-center justify-between px-6 border-b border-border bg-secondary/30">
                <h2 className="text-lg font-black">{editingPrinter ? 'Edit Printer' : 'Add New Printer'}</h2>
                <button onClick={() => setIsPrinterDrawerOpen(false)} className="p-2 rounded-full hover:bg-secondary text-muted-foreground transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                <form id="printerForm" onSubmit={handlePrinterSubmit} className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">Printer Name</label>
                    <input 
                      required
                      type="text" 
                      value={printerFormData.name}
                      onChange={(e) => setPrinterFormData({...printerFormData, name: e.target.value})}
                      className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors"
                      placeholder="e.g. Main Kitchen Printer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">Printer Type</label>
                    <select 
                      value={printerFormData.type}
                      onChange={(e) => setPrinterFormData({...printerFormData, type: e.target.value})}
                      className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors appearance-none"
                    >
                      <option value="RECEIPT">Receipt Printer</option>
                      <option value="KITCHEN">Kitchen Printer</option>
                      <option value="BAR">Bar Printer</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">Connection Type</label>
                    <select 
                      value={printerFormData.driver_type || 'ESCPOS_LAN'}
                      onChange={(e) => setPrinterFormData({...printerFormData, driver_type: e.target.value as any})}
                      className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors appearance-none"
                    >
                      <option value="ESCPOS_LAN">LAN / Wi-Fi</option>
                      <option value="ESCPOS_BT">Bluetooth / Serial</option>
                      <option value="ESCPOS_USB">USB / Windows Spooler</option>
                      <option value="VIRTUAL">Virtual (Testing)</option>
                    </select>
                  </div>

                  {printerFormData.driver_type !== 'VIRTUAL' && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">
                        {printerFormData.driver_type === 'ESCPOS_LAN' && 'IP Address'}
                        {printerFormData.driver_type === 'ESCPOS_BT' && 'Bluetooth / COM Port'}
                        {printerFormData.driver_type === 'ESCPOS_USB' && 'Windows Printer'}
                      </label>
                      {printerFormData.driver_type === 'ESCPOS_LAN' ? (
                        <input 
                          type="text" 
                          value={printerFormData.connection_string || printerFormData.ipAddress || ""}
                          onChange={(e) => setPrinterFormData({...printerFormData, connection_string: e.target.value, ipAddress: e.target.value})}
                          className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors font-mono"
                          placeholder="192.168.1.100"
                        />
                      ) : (
                        <select
                          value={printerFormData.connection_string || ""}
                          onChange={(e) => setPrinterFormData({...printerFormData, connection_string: e.target.value})}
                          className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors appearance-none font-mono"
                        >
                          <option value="">-- Select Detected Printer --</option>
                          {discoveredPrinters.filter(dp => dp.type === printerFormData.driver_type).map(dp => (
                            <option key={dp.port} value={dp.port}>
                              {dp.name} ({dp.description})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    {printerFormData.driver_type === 'ESCPOS_LAN' && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">Port</label>
                        <input 
                          type="number" 
                          value={printerFormData.port || 9100}
                          onChange={(e) => setPrinterFormData({...printerFormData, port: Number(e.target.value)})}
                          className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">Paper Width</label>
                      <select 
                        value={printerFormData.paperWidth || 80}
                        onChange={(e) => setPrinterFormData({...printerFormData, paperWidth: Number(e.target.value)})}
                        className="w-full h-11 px-4 bg-secondary border border-border rounded-xl text-sm font-bold focus:outline-none focus:border-primary transition-colors appearance-none"
                      >
                        <option value={80}>80mm</option>
                        <option value={58}>58mm</option>
                      </select>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-3 p-4 bg-secondary/50 rounded-xl border border-border">
                    <input 
                      type="checkbox" 
                      id="isActive"
                      checked={printerFormData.isActive}
                      onChange={(e) => setPrinterFormData({...printerFormData, isActive: e.target.checked})}
                      className="w-4 h-4 rounded border-border text-primary focus:ring-primary bg-background"
                    />
                    <label htmlFor="isActive" className="text-sm font-bold cursor-pointer">Printer is Active</label>
                  </div>
                </form>
              </div>

              <div className="p-6 border-t border-border bg-secondary/10 flex gap-3">
                <button 
                  onClick={() => setIsPrinterDrawerOpen(false)}
                  className="flex-1 h-12 bg-secondary text-foreground font-bold rounded-xl hover:bg-border transition-colors border border-border"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  form="printerForm"
                  disabled={isSaving}
                  className="flex-1 h-12 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/95 transition-all shadow-md shadow-primary/20 active:scale-[0.98] disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Printer'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

    </div>
  )
}
