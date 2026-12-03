import React, { useState, useEffect, useMemo } from "react"
import { shiftApi } from "../api/shiftApi"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowRightLeft, DollarSign, Clock,
  RefreshCw, Printer,
  CheckCircle2, BarChart, Activity,
  AlertCircle, Coins, Plus, ShieldAlert, Key,
  X, Search, Keyboard, Shield
} from "lucide-react"
import { useAuthStore, hasPermission } from "../store/authStore"
import { authService } from "../services/authService"
import { toast } from "../store/toastStore"

// Constants & Types

interface CashDrop {
  id: string
  time: string
  amount: number
  reason: string
  destination: string
  printed: boolean
}

interface PaidOut {
  id: string
  time: string
  purpose: string
  amount: number
  approvedBy: string
}

interface ShiftActivity {
  id: string
  time: string
  type: string
  description: string
  severity: "info" | "warning" | "error" | "success"
}

interface Transaction {
  time: string
  orderNo: string
  customer: string
  paymentMethod: string
  amount: number
  cashier: string
  status: "Completed" | "Refunded" | "Pending"
}

interface ShiftRecord {
  id: string
  date: string
  cashier: string
  till: string
  openingFloat: number
  expectedCash: number
  actualCash: number
  difference: number
  shiftTime: string
  status: "Balanced" | "Discrepancy"
}

export default function CashierManagement() {
  const { user: currentUser } = useAuthStore()

  // --- CORE SHIFT ACTIVE STATE ---
  const [activeShift, setActiveShift] = useState<any>(null)
  const [shiftHistory, setShiftHistory] = useState<ShiftRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchShiftData = async () => {
    try {
      setIsLoading(true)
      const [activeRes, historyRes] = await Promise.all([
        shiftApi.getActiveShift(),
        shiftApi.getShiftHistory()
      ])
      const resolvedActive = (activeRes as any)?.id
        ? activeRes
        : ((activeRes as any)?.data ?? null)
      const resolvedHistory = Array.isArray(historyRes)
        ? historyRes
        : (Array.isArray((historyRes as any)?.data) ? (historyRes as any).data : [])
      setActiveShift(resolvedActive)
      setShiftHistory(resolvedHistory)
      useAuthStore.getState().setCashierSessionId(resolvedActive?.id || null)
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchShiftData()
  }, [])

  const isShiftActive = !!activeShift
  const openingFloat = activeShift?.openingFloat || 0
  const cashierName = activeShift?.cashierName || currentUser?.name || "Cashier"
  const employeeId = activeShift?.terminalId || "Main Till #1"
  const tillName = activeShift?.terminalId || "Main Till #1"

  const cashDrops = activeShift?.cashDrops || []
  const paidOuts = activeShift?.paidOuts || []
  const shiftActivities = activeShift?.shiftActivities || []
  const transactions = activeShift?.transactions || []

  // Simulated Time states
  const [currentTime, setCurrentTime] = useState(new Date())
  const [currentSeconds, setCurrentSeconds] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date())
      if (activeShift?.openedAt) {
        setCurrentSeconds(Math.max(0, Math.floor((new Date().getTime() - new Date(activeShift.openedAt).getTime()) / 1000)))
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [activeShift])

  const shiftSeconds = currentSeconds

  // UI Interactive States
  const [showCashDropModal, setShowCashDropModal] = useState(false)
  const [showPaidOutModal, setShowPaidOutModal] = useState(false)
  const [showClosingPanel, setShowClosingPanel] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")

  // Form States - Cash Drop
  const [dropAmount, setDropAmount] = useState("")
  const [dropReason, setDropReason] = useState("Safe Deposit")
  const [dropPrintReceipt, setDropPrintReceipt] = useState(true)

  // Form States - Paid Out
  const [poAmount, setPoAmount] = useState("")
  const [poPurpose, setPoPurpose] = useState("Petty Cash")
  const [poCustomReason, setPoCustomReason] = useState("")
  const [poManagerPin, setPoManagerPin] = useState("")

  // Discrepancy Matrix
  const [discrepancyReason, setDiscrepancyReason] = useState("Discrepancy under investigation")
  const [discrepancyNotes, setDiscrepancyNotes] = useState("")

  // Shift Close Wizard Steps
  const [closeStep, setCloseStep] = useState(1)
  const [countedCash, setCountedCash] = useState("")
  const [closeManagerPin, setCloseManagerPin] = useState("")
  const [closePrintReport, setClosePrintReport] = useState(true)

  // New Shift Initialization
  const [newOpeningFloat, setNewOpeningFloat] = useState("")
  const [isEditingFloat, setIsEditingFloat] = useState(false)
  const [editFloatValue, setEditFloatValue] = useState("")

  // --- CALCULATE SHIFT METRICS ---
  const salesSummary = useMemo(() => {
    return activeShift?.metrics || { cashSales: 0, onlineSales: 0, refunds: 0, discounts: 0, totalOrders: 0 }
  }, [activeShift])

  const totalCashDrops = activeShift?.metrics?.totalCashDrops || 0
  const totalPaidOuts = activeShift?.metrics?.totalPaidOuts || 0
  const expectedDrawerBalance = activeShift?.expectedCash || 0

  // Shift Duration Formatter
  const formattedShiftDuration = useMemo(() => {
    const hrs = Math.floor(shiftSeconds / 3600)
    const mins = Math.floor((shiftSeconds % 3600) / 60)
    const secs = shiftSeconds % 60
    return `${hrs}h ${mins}m ${secs}s`
  }, [shiftSeconds])

  // --- KEYBOARD SHORTCUTS LISTENERS ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const isInput = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA" || t?.tagName === "SELECT" || !!t?.isContentEditable
      if (e.key === "Escape") {
        setShowCashDropModal(false)
        setShowPaidOutModal(false)
        setShowClosingPanel(false)
        setShowShortcuts(false)
      }

      // Ctrl + / for shortcuts
      if (e.ctrlKey && e.key === "/") {
        e.preventDefault()
        setShowShortcuts(true)
        return
      }

      if (isInput) return
      if (e.key === "F2") {
        e.preventDefault()
        document.getElementById("txSearch")?.focus()
      }
      if (e.key === "F4") {
        e.preventDefault()
        setShowCashDropModal(true)
      }
      if (e.key === "F5") {
        e.preventDefault()
        handleRefresh()
      }
      if (e.key === "F6") {
        e.preventDefault()
        handlePrintReport()
      }
      if (e.key === "F8") {
        e.preventDefault()
        setShowClosingPanel(true)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  // --- ACTION HANDLERS ---
  const handleRefresh = () => {
    setIsRefreshing(true)
    fetchShiftData().then(() => {
      setTimeout(() => setIsRefreshing(false), 800)
    })
  }

  const printShiftSummary = (opts?: { closed?: boolean; counted?: number; difference?: number; notes?: string }) => {
    if (!activeShift) {
      toast.error("No Active Shift", "Open a shift first to preview the shift report.")
      return
    }
    const win = window.open("", "_blank", "width=420,height=680")
    if (!win) {
      toast.error("Popup Blocked", "Allow popups to print the shift summary.")
      return
    }
    const totalRev = (salesSummary.cashSales || 0) + (salesSummary.onlineSales || 0)
    const closedRows = opts?.closed
      ? `
          <div class="row"><span>Actual Counted Cash:</span><span>Rs. ${(opts.counted || 0).toLocaleString()}</span></div>
          <div class="row bold"><span>Difference:</span><span>${(opts.difference || 0) === 0 ? "Rs. 0 (Balanced)" : `${(opts.difference || 0) > 0 ? "+" : "-"}Rs. ${Math.abs(opts.difference || 0).toLocaleString()}`}</span></div>
          ${opts.notes ? `<div class="row"><span>Notes:</span><span>${opts.notes}</span></div>` : ""}
        `
      : ""
    win.document.write(`<!doctype html>
      <html>
        <head>
          <title>Shift Report - ${activeShift.id}</title>
          <style>
            body { font-family: monospace; padding: 18px; color: #111; font-size: 12px; }
            h2 { text-align: center; margin: 0 0 6px; font-size: 15px; }
            p.sub { text-align: center; margin: 0 0 12px; font-size: 11px; color: #555; }
            .line { border-top: 1px dashed #999; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; margin: 5px 0; gap: 8px; }
            .bold { font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>FLAME CRUST POS - ${opts?.closed ? "Z-REPORT (CLOSED)" : "SHIFT SUMMARY"}</h2>
          <p class="sub">${activeShift.id} • ${tillName}</p>
          <div class="line"></div>
          <div class="row"><span>Cashier:</span><span class="bold">${cashierName}</span></div>
          <div class="row"><span>Opened:</span><span>${new Date(activeShift.openedAt).toLocaleString()}</span></div>
          ${opts?.closed ? `<div class="row"><span>Closed:</span><span>${new Date().toLocaleString()}</span></div>` : ""}
          <div class="line"></div>
          <div class="row"><span>Opening Balance:</span><span>Rs. ${openingFloat.toLocaleString()}</span></div>
          <div class="row"><span>Cash Sales:</span><span>Rs. ${(salesSummary.cashSales || 0).toLocaleString()}</span></div>
          <div class="row"><span>Online / Card Sales:</span><span>Rs. ${(salesSummary.onlineSales || 0).toLocaleString()}</span></div>
          <div class="row bold"><span>Total Sales (${salesSummary.totalOrders} orders):</span><span>Rs. ${totalRev.toLocaleString()}</span></div>
          <div class="line"></div>
          <div class="row"><span>Cash Drops:</span><span>- Rs. ${totalCashDrops.toLocaleString()}</span></div>
          <div class="row"><span>Paid Outs:</span><span>- Rs. ${totalPaidOuts.toLocaleString()}</span></div>
          <div class="row bold"><span>Expected Cash in Till:</span><span>Rs. ${expectedDrawerBalance.toLocaleString()}</span></div>
          ${closedRows}
          <div class="line"></div>
          <p class="sub">${opts?.closed ? "SHIFT CLOSED & RECONCILED" : "LIVE SHIFT PREVIEW (UNCLOSED)"}</p>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>`)
    win.document.close()
  }

  const handlePrintReport = () => {
    printShiftSummary({ closed: false })
  }

  const handleCashDropSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeShift?.id) return
    const amt = parseFloat(dropAmount)
    if (!amt || isNaN(amt) || amt <= 0) {
      toast.error("Invalid Amount", "Please enter a valid cash drop amount.")
      return
    }
    if (amt > expectedDrawerBalance) {
      if (!confirm("Warning: Drop amount exceeds expected register cash. Proceed?")) return
    }

    try {
      await shiftApi.addCashDrop(activeShift.id, amt, dropReason, dropReason === "Safe Deposit" ? "Safe Deposit" : "Manager Collection")
      setDropAmount("")
      setShowCashDropModal(false)
      fetchShiftData()
      toast.success("Cash Drop Recorded", `Rs. ${amt.toLocaleString()} dropped to ${dropReason}.`)
    } catch (e: any) {
      toast.error("Error", e.response?.data?.error || "Failed to log cash drop")
    }
  }

  const handlePaidOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeShift?.id) return
    const amt = parseFloat(poAmount)
    if (!amt || isNaN(amt) || amt <= 0) {
      toast.error("Invalid Amount", "Please enter a valid payout amount.")
      return
    }
    const poPinOk = await authService.verifyManagerPin(poManagerPin)
    if (!poPinOk) {
      toast.error("Unauthorized", "Invalid Manager Authorization PIN.")
      return
    }
    const purpose = poPurpose === "Custom Reason" ? poCustomReason.trim() : poPurpose
    const approvedBy = currentUser?.name || "Manager"
    try {
      await shiftApi.addPaidOut(activeShift.id, amt, purpose, approvedBy)
      setPoAmount("")
      setPoCustomReason("")
      setPoManagerPin("")
      setShowPaidOutModal(false)
      fetchShiftData()
      toast.success("Paid Out Recorded", `Payout of Rs. ${amt.toLocaleString()} approved by ${approvedBy}.`)
    } catch (e: any) {
      toast.error("Error", e.response?.data?.error || "Failed to log paid out")
    }
  }

  const executeCloseShift = async () => {
    if (!activeShift?.id) return
    const actual = parseFloat(countedCash)
    if (countedCash.trim() === "" || isNaN(actual) || actual < 0) {
      toast.error("Invalid Amount", "Please enter actual counted cash in the drawer.")
      return
    }
    const closePinOk = await authService.verifyManagerPin(closeManagerPin)
    if (!closePinOk) {
      toast.error("Unauthorized", "Invalid Manager Authorization PIN.")
      return
    }
    const diff = actual - expectedDrawerBalance
    const finalNotes = diff !== 0
      ? [discrepancyReason, discrepancyNotes.trim()].filter(Boolean).join(" — ")
      : discrepancyNotes.trim()
    try {
      await shiftApi.closeShift(activeShift.id, actual, finalNotes)
      if (closePrintReport) {
        printShiftSummary({ closed: true, counted: actual, difference: diff, notes: finalNotes })
      }
      useAuthStore.getState().setCashierSessionId(null)
      setShowClosingPanel(false)
      setCountedCash("")
      setCloseManagerPin("")
      setDiscrepancyNotes("")
      fetchShiftData()
      toast.success("Shift Closed", "Register closed and saved to Shift History.")
    } catch (e: any) {
      toast.error("Error", e.response?.data?.error || "Failed to close shift")
    }
  }

  const executeOpenShift = async () => {
    const floatVal = Math.max(0, parseFloat(newOpeningFloat) || 0)
    try {
      const res = await shiftApi.startShift(floatVal, "Main Till #1")
      const createdShift = (res as any)?.id ? res : (res as any)?.data
      if (createdShift?.id) {
        useAuthStore.getState().setCashierSessionId(createdShift.id)
      }
      setNewOpeningFloat("")
      fetchShiftData()
      toast.success("Branch Opened", `Opening balance set to Rs. ${floatVal.toLocaleString()}.`)
    } catch (e: any) {
      const errMsg = e.response?.data?.error || e.message || "Failed to start shift"
      toast.error("Error", errMsg)
      if (String(errMsg).toLowerCase().includes("open shift")) {
        fetchShiftData()
      }
    }
  }

  const executeUpdateOpeningFloat = async () => {
    if (!activeShift?.id) return
    const floatVal = Math.max(0, parseFloat(editFloatValue) || 0)
    try {
      await shiftApi.updateOpeningFloat(activeShift.id, floatVal)
      setIsEditingFloat(false)
      fetchShiftData()
      toast.success("Updated", `Opening balance updated to Rs. ${floatVal.toLocaleString()}.`)
    } catch (e: any) {
      toast.error("Error", e.response?.data?.error || "Failed to update opening balance")
    }
  }


  if (!hasPermission('VIEW_CASHIERS') && currentUser?.role !== 'Admin' && currentUser?.role !== 'Super Admin') {
    return (
      <div className="h-full flex items-center justify-center min-h-[calc(100vh-100px)]">
        <div className="text-center space-y-4">
          <Shield className="w-12 h-12 text-red-500 mx-auto" />
          <h2 className="text-2xl font-bold">Access Denied</h2>
          <p className="text-slate-500">You do not have permission to view Cashier Management.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto text-foreground pb-12">

      {/* ====================================================
          HEADER & METADATA BAR
          ==================================================== */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between p-6 bg-card border border-border rounded-3xl gap-4 shadow-sm relative overflow-hidden">
        {/* Glow indicator */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full filter blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-gradient-to-tr from-primary to-orange-500 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-primary/20 font-black text-2xl tracking-tighter">
            TS
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
              Cashier & Shift Management
              <span className={`text-[10px] border px-2 py-0.5 rounded-full font-black uppercase tracking-wider ${isShiftActive
                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                : 'bg-red-500/10 text-red-500 border-red-500/20'
                }`}>
                {isShiftActive ? "Shift Open" : "Register Closed"}
              </span>
            </h1>
            <p className="text-xs text-muted-foreground font-bold mt-1 flex items-center gap-1.5 flex-wrap">
              <span>Business Day: 6AM–6AM</span>
              <span className="w-1 h-1 rounded-full bg-border" />
              <span>Today: {currentTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              {isShiftActive && (
                <>
                  <span className="w-1 h-1 rounded-full bg-border" />
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <span className="tabular-nums font-black text-foreground">Active: {formattedShiftDuration}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            onClick={handleRefresh}
            className={`p-2.5 bg-secondary hover:bg-border rounded-xl text-muted-foreground hover:text-foreground border border-border relative transition-colors ${isRefreshing ? 'animate-spin' : ''}`}
            title="Refresh shift counters"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {isShiftActive ? (
            <>
              <button
                onClick={() => setShowCashDropModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-black text-foreground hover:bg-secondary/80 transition-colors"
              >
                <ArrowRightLeft className="w-4 h-4 text-orange-500" /> Cash Drop [F4]
              </button>

              <button
                onClick={() => setShowPaidOutModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-black text-foreground hover:bg-secondary/80 transition-colors"
              >
                <DollarSign className="w-4 h-4 text-sky-500" /> Paid Out
              </button>

              <button
                onClick={handlePrintReport}
                className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-black text-foreground hover:bg-secondary/80 transition-colors"
              >
                <Printer className="w-4 h-4" /> Print Preview [F6]
              </button>

              <button
                onClick={() => setShowClosingPanel(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-red-500 text-white rounded-xl text-xs font-black hover:bg-red-600 shadow-md shadow-red-500/10 transition-all active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" /> Close Shift [F8]
              </button>
            </>
          ) : (
            <span className="text-xs font-black text-amber-500 bg-amber-500/10 border border-amber-500/20 px-3 py-2 rounded-xl">
              Enter Opening Balance Below to Start Shift
            </span>
          )}
        </div>
      </div>

      {/* ====================================================
          OPEN NEW SHIFT CARD (WHEN REGISTER IS CLOSED)
          ==================================================== */}
      {!isShiftActive && !isLoading && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            executeOpenShift()
          }}
          className="p-6 bg-gradient-to-br from-primary/10 via-card to-orange-500/5 border-2 border-primary/30 rounded-3xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6"
        >
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-black tracking-widest text-primary">Register Closed</span>
            <h2 className="text-xl font-black text-foreground">Start Shift &amp; Set Opening Balance</h2>
            <p className="text-xs text-muted-foreground font-bold">
              Cashier drawer mein maujood opening cash (Rs.) enter karein aur shift start karein.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[0, 5000, 10000, 20000, 50000].map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewOpeningFloat(String(preset))}
                  className="px-2.5 py-1 rounded-lg bg-secondary hover:bg-primary hover:text-primary-foreground border border-border text-[11px] font-black transition-colors"
                >
                  Rs. {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 shrink-0">
            <div className="space-y-1">
              <label className="text-[10px] uppercase font-black tracking-wider text-muted-foreground block">
                Opening Balance (Rs.)
              </label>
              <div className="relative w-full sm:w-52">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-black">Rs</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={newOpeningFloat}
                  onChange={(e) => setNewOpeningFloat(e.target.value)}
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-background border border-border focus:border-primary text-sm font-black outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="h-11 px-6 bg-primary text-primary-foreground rounded-xl text-xs font-black uppercase tracking-wider hover:bg-primary/95 shadow-lg shadow-primary/20 flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" /> Open Active Shift
            </button>
          </div>
        </form>
      )}

      {/* ====================================================
          TOP SUMMARY CARDS (KPI BLOCK)
          ==================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* KPI 1: Today's Accrual Sales */}
        <div className="p-6 bg-card border border-border rounded-3xl shadow-sm flex items-start gap-4">
          <div className="w-12 h-12 bg-secondary rounded-xl flex items-center justify-center border border-border shrink-0 text-emerald-500">
            <BarChart className="w-6 h-6" />
          </div>
          <div className="space-y-1 w-full min-w-0">
            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-wider block">Today's Sales</span>
            <h3 className="text-xl font-black text-foreground">Rs. {isShiftActive ? (salesSummary.cashSales + salesSummary.onlineSales).toLocaleString() : 0}</h3>
            <p className="text-[10px] text-muted-foreground font-bold">Total revenue accrued during this shift</p>
          </div>
        </div>

        {/* KPI 2: Orders Count */}
        <div className="p-6 bg-card border border-border rounded-3xl shadow-sm flex items-start gap-4">
          <div className="w-12 h-12 bg-secondary rounded-xl flex items-center justify-center border border-border shrink-0 text-primary">
            <Activity className="w-6 h-6" />
          </div>
          <div className="space-y-1 w-full min-w-0">
            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-wider block">Orders Count</span>
            <h3 className="text-xl font-black text-foreground">{isShiftActive ? salesSummary.totalOrders : 0}</h3>
            <p className="text-[10px] text-muted-foreground font-bold">Total transactions processed</p>
          </div>
        </div>

        {/* KPI 3: Drawer Cash Balance */}
        <div className="p-6 bg-card border border-border rounded-3xl shadow-sm flex items-start gap-4">
          <div className="w-12 h-12 bg-secondary rounded-xl flex items-center justify-center border border-border shrink-0 text-orange-500">
            <Coins className="w-6 h-6" />
          </div>
            <div className="space-y-1 w-full">
              <span className="text-[10px] text-muted-foreground uppercase font-black tracking-wider block">Expected Cash in Till</span>
              <h3 className="text-xl font-black text-primary">Rs. {isShiftActive ? expectedDrawerBalance.toLocaleString() : 0}</h3>
              {isShiftActive && isEditingFloat ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="number"
                    min="0"
                    value={editFloatValue}
                    onChange={(e) => setEditFloatValue(e.target.value)}
                    placeholder="0"
                    className="w-24 h-7 px-2 rounded-lg bg-secondary border border-border text-xs font-black outline-none focus:border-primary"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={executeUpdateOpeningFloat}
                    className="px-2.5 h-7 rounded-lg bg-primary text-primary-foreground text-[10px] font-black"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingFloat(false)}
                    className="px-2 h-7 rounded-lg bg-secondary text-muted-foreground text-[10px] font-bold"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <p className="text-[10px] text-muted-foreground font-semibold leading-tight flex items-center gap-2">
                  <span>
                    Opening Balance: <span className="text-foreground font-bold">Rs. {isShiftActive ? openingFloat.toLocaleString() : 0}</span>
                  </span>
                  {isShiftActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditFloatValue(String(openingFloat));
                        setIsEditingFloat(true);
                      }}
                      className="text-primary hover:underline font-black uppercase text-[9px]"
                    >
                      Edit
                    </button>
                  )}
                </p>
              )}
            </div>
        </div>

      </div>



      {/* Section: Recent Shift Transactions table */}
      <div className="p-6 bg-card border border-border rounded-3xl shadow-sm space-y-4 mb-6">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-foreground">Recent Shift Transactions</h3>
            <p className="text-[10px] text-muted-foreground font-bold mt-0.5">Logs of orders processed in this counter till register.</p>
          </div>
          <div className="relative w-48 shrink-0">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"><Search className="w-3.5 h-3.5" /></span>
            <input
              id="txSearch"
              type="text"
              placeholder="Search transaction [F2]..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-8 pl-8 pr-2 rounded-lg bg-secondary border border-border text-xs outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left text-xs font-bold border-collapse">
            <thead className="sticky top-0 bg-card z-10">
              <tr className="border-b border-border text-muted-foreground text-[10px] uppercase font-black tracking-wider">
                <th className="py-2.5">Time</th>
                <th className="py-2.5">Order ID</th>
                <th className="py-2.5">Customer</th>
                <th className="py-2.5">Payment</th>
                <th className="py-2.5">Amount</th>
                <th className="py-2.5">Cashier</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {(() => {
                const filteredTx = transactions.filter((t: any) => !searchTerm || String(t.orderNo || "").toLowerCase().includes(searchTerm.toLowerCase()) || String(t.customer || "").toLowerCase().includes(searchTerm.toLowerCase()))
                if (filteredTx.length === 0) {
                  return (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-muted-foreground font-bold">
                        {isShiftActive ? "No transactions recorded in this shift yet." : "Open a shift to track live register transactions."}
                      </td>
                    </tr>
                  )
                }
                return filteredTx.map((tx: any, idx: number) => {
                  const st = String(tx.status || "").toUpperCase()
                  const formattedTime = tx.time ? new Date(tx.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"
                  return (
                    <tr key={idx} className="hover:bg-secondary/20 transition-colors">
                      <td className="py-2.5 text-muted-foreground">{formattedTime}</td>
                      <td className="py-2.5 text-foreground">{tx.orderNo}</td>
                      <td className="py-2.5 text-foreground">{tx.customer}</td>
                      <td className="py-2.5">
                        <span className="text-[9px] bg-secondary border border-border px-2 py-0.5 rounded font-black text-foreground">{tx.paymentMethod}</span>
                      </td>
                      <td className="py-2.5 text-foreground">Rs. {Number(tx.amount || 0).toLocaleString()}</td>
                      <td className="py-2.5 text-muted-foreground">{tx.cashier}</td>
                      <td className="py-2.5 text-right">
                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${st === "COMPLETED" ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" :
                          st === "REFUNDED" || st === "CANCELLED" ? "bg-red-500/10 text-red-500 border-red-500/20" :
                            "bg-amber-500/10 text-amber-500 border-amber-500/20"
                          }`}>
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  )
                })
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section: Live Cash Movements (Drops & Paid Outs) & Closed Shift History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="p-6 bg-card border border-border rounded-3xl shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-foreground">Cash Drops & Paid Outs</h3>
              <p className="text-[10px] text-muted-foreground font-bold mt-0.5">Live cash withdrawals & safe drops in current shift</p>
            </div>
            <div className="text-right text-[10px] font-black">
              <span className="text-orange-500 block">Drops: Rs. {totalCashDrops.toLocaleString()}</span>
              <span className="text-sky-500 block">Paid Outs: Rs. {totalPaidOuts.toLocaleString()}</span>
            </div>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
            {cashDrops.length === 0 && paidOuts.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground font-bold">No cash drops or paid outs in this shift.</p>
            ) : (
              <>
                {cashDrops.map((d: CashDrop) => (
                  <div key={d.id} className="p-3 bg-secondary/30 border border-border rounded-2xl flex items-center justify-between text-xs font-bold">
                    <div>
                      <span className="text-orange-500 font-black uppercase text-[10px] mr-2">Cash Drop</span>
                      <span className="text-foreground">{d.reason}</span>
                      <span className="block text-[10px] text-muted-foreground mt-0.5">
                        {d.destination} • {d.time ? new Date(d.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                      </span>
                    </div>
                    <span className="font-black text-foreground">- Rs. {Number(d.amount || 0).toLocaleString()}</span>
                  </div>
                ))}
                {paidOuts.map((p: PaidOut) => (
                  <div key={p.id} className="p-3 bg-secondary/30 border border-border rounded-2xl flex items-center justify-between text-xs font-bold">
                    <div>
                      <span className="text-sky-500 font-black uppercase text-[10px] mr-2">Paid Out</span>
                      <span className="text-foreground">{p.purpose}</span>
                      <span className="block text-[10px] text-muted-foreground mt-0.5">
                        Approved by {p.approvedBy} • {p.time ? new Date(p.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                      </span>
                    </div>
                    <span className="font-black text-foreground">- Rs. {Number(p.amount || 0).toLocaleString()}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div className="p-6 bg-card border border-border rounded-3xl shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-foreground">Closed Shift History</h3>
            <p className="text-[10px] text-muted-foreground font-bold mt-0.5">Recent closed register sessions from database</p>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
            {shiftHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground font-bold">No closed shifts recorded yet.</p>
            ) : (
              shiftHistory.slice(0, 10).map((sh) => (
                <div key={sh.id} className="p-3 bg-secondary/30 border border-border rounded-2xl flex items-center justify-between text-xs font-bold">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-foreground">{sh.id}</span>
                      <span className="text-muted-foreground">• {sh.cashier}</span>
                    </div>
                    <span className="block text-[10px] text-muted-foreground mt-0.5">
                      {sh.date ? new Date(sh.date).toLocaleDateString([], { day: "2-digit", month: "short" }) : ""} • Opening Rs. {Number(sh.openingFloat || 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block font-black text-foreground">Counted: Rs. {Number(sh.actualCash || 0).toLocaleString()}</span>
                    <span className={`text-[10px] font-black ${sh.difference === 0 ? "text-emerald-500" : sh.difference > 0 ? "text-sky-500" : "text-red-500"}`}>
                      {sh.difference === 0 ? "Balanced" : `${sh.difference > 0 ? "+" : "-"}Rs. ${Math.abs(sh.difference).toLocaleString()}`}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ====================================================
          MODAL: CASH DROP
          ==================================================== */}
      <AnimatePresence>
        {showCashDropModal && (
          <div className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card border border-border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl relative overflow-hidden"
            >
              <button
                onClick={() => setShowCashDropModal(false)}
                className="absolute top-4 right-4 p-1.5 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-base font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-orange-500" /> Perform Safe Cash Drop
              </h3>
              <p className="text-xs text-muted-foreground font-bold">Transfer excess register notes to safe storage vault or manager cash box.</p>

              <form onSubmit={handleCashDropSubmit} className="space-y-4 text-xs font-bold">
                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-black text-muted-foreground">Amount (Rs)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">Rs</span>
                    <input
                      type="number"
                      placeholder="0.00"
                      value={dropAmount}
                      onChange={(e) => setDropAmount(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-xl bg-secondary border border-border text-xs font-black outline-none"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 pt-1.5">
                    {[500, 1000, 2000, 5000, 10000].map(val => (
                      <button
                        type="button"
                        key={val}
                        onClick={() => setDropAmount(val.toString())}
                        className="py-1 bg-secondary hover:bg-border rounded text-[10px] font-black border border-border/50 text-foreground"
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-black text-muted-foreground">Drop Destination / Purpose</label>
                  <select
                    value={dropReason}
                    onChange={(e) => setDropReason(e.target.value)}
                    className="w-full h-10 px-2 rounded-xl bg-secondary border border-border text-xs font-bold outline-none"
                  >
                    <option value="Safe Deposit">Safe Deposit Vault</option>
                    <option value="Manager Collection">Manager Collection</option>
                    <option value="Main Till Drop">Transfer to Main Counter</option>
                  </select>
                </div>

                <div className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-xl">
                  <span className="text-muted-foreground">Print Thermal receipt immediately</span>
                  <input
                    type="checkbox"
                    checked={dropPrintReceipt}
                    onChange={(e) => setDropPrintReceipt(e.target.checked)}
                    className="w-4 h-4 rounded cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCashDropModal(false)}
                    className="h-10 bg-secondary border border-border hover:bg-border rounded-xl font-black text-xs uppercase"
                  >
                    Cancel [Esc]
                  </button>
                  <button
                    type="submit"
                    className="h-10 bg-primary text-white rounded-xl font-black text-xs uppercase hover:bg-primary/95 shadow-md shadow-primary/10"
                  >
                    Confirm Drop
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ====================================================
          MODAL: PAID OUT EXPENSE
          ==================================================== */}
      <AnimatePresence>
        {showPaidOutModal && (
          <div className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card border border-border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl relative overflow-hidden"
            >
              <button
                onClick={() => setShowPaidOutModal(false)}
                className="absolute top-4 right-4 p-1.5 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-base font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-sky-500" /> Record Paid Out Expense
              </h3>
              <p className="text-xs text-muted-foreground font-bold">Withdraw cash from the active till drawer for petty expenses (requires approval).</p>

              <form onSubmit={handlePaidOutSubmit} className="space-y-4 text-xs font-bold">
                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-black text-muted-foreground">Amount (Rs)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">Rs</span>
                    <input
                      type="number"
                      placeholder="0.00"
                      value={poAmount}
                      onChange={(e) => setPoAmount(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-xl bg-secondary border border-border text-xs font-black outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-black text-muted-foreground">Withdrawal Purpose</label>
                  <select
                    value={poPurpose}
                    onChange={(e) => setPoPurpose(e.target.value)}
                    className="w-full h-10 px-2 rounded-xl bg-secondary border border-border text-xs font-bold outline-none"
                  >
                    <option value="Cleaning Supplies">Cleaning Supplies</option>
                    <option value="Maintenance / Repairs">Maintenance / Repairs</option>
                    <option value="Kitchen raw supplies emergency">Kitchen Raw Supplies Emergency</option>
                    <option value="Petty Cash Refill">Petty Cash Refill</option>
                    <option value="Custom Reason">Custom Reason (Specify Below)</option>
                  </select>
                </div>

                {poPurpose === "Custom Reason" && (
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-black text-muted-foreground">Specify Custom Purpose</label>
                    <input
                      type="text"
                      placeholder="Enter specific purpose..."
                      value={poCustomReason}
                      onChange={(e) => setPoCustomReason(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-secondary border border-border text-xs font-black outline-none"
                      required
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-black text-muted-foreground">Manager Auth PIN</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Key className="w-3.5 h-3.5" /></span>
                    <input
                      type="password"
                      placeholder="••••"
                      maxLength={4}
                      value={poManagerPin}
                      onChange={(e) => setPoManagerPin(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-xl bg-secondary border border-border text-xs font-black outline-none tracking-widest text-center"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPaidOutModal(false)}
                    className="h-10 bg-secondary border border-border hover:bg-border rounded-xl font-black text-xs uppercase"
                  >
                    Cancel [Esc]
                  </button>
                  <button
                    type="submit"
                    className="h-10 bg-primary text-white rounded-xl font-black text-xs uppercase hover:bg-primary/95 shadow-md shadow-primary/10"
                  >
                    Approve & Save
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ====================================================
          DRAWER: SHIFT CLOSING PANEL (FAST 1-STEP)
          ==================================================== */}
      <AnimatePresence>
        {showClosingPanel && (
          <div className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex justify-end">
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="bg-card border-l border-border w-full max-w-xl h-full p-6 flex flex-col justify-between shadow-2xl overflow-y-auto custom-scrollbar"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  executeCloseShift()
                }}
                className="space-y-5"
              >
                <div className="flex justify-between items-center border-b border-border pb-4">
                  <div>
                    <h3 className="text-base font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                      <ShieldAlert className="w-5 h-5 text-red-500" /> Close Shift
                    </h3>
                    <p className="text-[11px] text-muted-foreground font-bold mt-0.5">
                      Verify live cash &amp; non-cash totals, enter counted cash, and authorize with Manager PIN.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowClosingPanel(false)}
                    className="p-1.5 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Live Shift Breakdown */}
                <div className="space-y-2 text-xs font-bold border border-border rounded-2xl p-4 bg-secondary/20">
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">Opening Balance:</span>
                    <span className="text-foreground">Rs. {openingFloat.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">Cash Sales:</span>
                    <span className="text-emerald-500">+ Rs. {(salesSummary.cashSales || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">Online / Non-Cash Sales:</span>
                    <span className="text-foreground">Rs. {(salesSummary.onlineSales || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">Cash Drops ({cashDrops.length}):</span>
                    <span className="text-orange-500">- Rs. {totalCashDrops.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-muted-foreground">Paid Outs ({paidOuts.length}):</span>
                    <span className="text-sky-500">- Rs. {totalPaidOuts.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 font-black text-sm">
                    <span className="text-foreground">Expected Cash in Till:</span>
                    <span className="text-primary">Rs. {expectedDrawerBalance.toLocaleString()}</span>
                  </div>
                </div>

                {/* Counted Cash Input */}
                <div className="space-y-2 text-xs font-bold">
                  <div className="flex items-center justify-between">
                    <label className="text-muted-foreground uppercase text-[10px]">Actual Counted Cash (Rs)</label>
                    <button
                      type="button"
                      onClick={() => setCountedCash(String(Math.max(0, expectedDrawerBalance)))}
                      className="text-[10px] font-black text-primary hover:underline uppercase"
                    >
                      Match Expected (Rs. {expectedDrawerBalance.toLocaleString()})
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground font-black">Rs</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={countedCash}
                      onChange={(e) => setCountedCash(e.target.value)}
                      className="w-full h-11 pl-10 pr-3 rounded-xl bg-secondary border border-border focus:border-primary text-sm font-black outline-none"
                      required
                    />
                  </div>
                </div>

                {/* Difference Preview */}
                {countedCash.trim() !== "" && !isNaN(parseFloat(countedCash)) && (() => {
                  const diff = parseFloat(countedCash) - expectedDrawerBalance
                  return (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-3 rounded-xl bg-secondary/40 border border-border text-xs font-black">
                        <span className="text-muted-foreground">Calculated Difference:</span>
                        <span className={diff === 0 ? "text-emerald-500" : diff > 0 ? "text-sky-500" : "text-red-500"}>
                          {diff === 0 ? "Rs. 0 (Balanced)" : diff > 0 ? `+Rs. ${diff.toLocaleString()} (OVERAGE)` : `-Rs. ${Math.abs(diff).toLocaleString()} (SHORTAGE)`}
                        </span>
                      </div>

                      {diff !== 0 && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl space-y-3">
                          <h4 className="text-[10px] uppercase font-black text-red-500 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5" /> Discrepancy Note
                          </h4>
                          <select
                            value={discrepancyReason}
                            onChange={(e) => setDiscrepancyReason(e.target.value)}
                            className="w-full h-9 px-2 rounded-lg bg-card border border-border text-xs font-bold outline-none"
                          >
                            <option>Discrepancy under investigation</option>
                            <option>Cashier counted incorrectly</option>
                            <option>Unrecorded petty cash payout</option>
                            <option>Incorrect change given to customer</option>
                            <option>System technical error</option>
                          </select>
                          <textarea
                            value={discrepancyNotes}
                            onChange={(e) => setDiscrepancyNotes(e.target.value)}
                            placeholder="Optional manager notes..."
                            className="w-full h-14 p-2 rounded-lg bg-card border border-border text-xs resize-none outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* Manager PIN & Print */}
                <div className="space-y-2 text-xs font-bold">
                  <label className="text-muted-foreground uppercase text-[10px] block">Manager Override PIN</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"><Key className="w-3.5 h-3.5" /></span>
                    <input
                      type="password"
                      placeholder="••••"
                      maxLength={4}
                      value={closeManagerPin}
                      onChange={(e) => setCloseManagerPin(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 rounded-xl bg-secondary border border-border focus:border-primary text-sm font-black outline-none tracking-widest text-center"
                      required
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 bg-secondary/40 border border-border rounded-xl text-xs font-bold cursor-pointer">
                  <span className="text-muted-foreground">Print closing Z-Report</span>
                  <input
                    type="checkbox"
                    checked={closePrintReport}
                    onChange={(e) => setClosePrintReport(e.target.checked)}
                    className="w-4 h-4 rounded cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowClosingPanel(false)}
                    className="h-11 bg-secondary border border-border hover:bg-border rounded-xl font-black text-xs uppercase"
                  >
                    Cancel [Esc]
                  </button>
                  <button
                    type="submit"
                    className="h-11 bg-red-500 text-white font-black text-xs uppercase rounded-xl hover:bg-red-600 shadow-md shadow-red-500/10"
                  >
                    Close Register Session
                  </button>
                </div>
              </form>

              {/* Accruals Report Preview at bottom */}
              <div className="mt-6 pt-5 border-t border-border space-y-3">
                <span className="text-[10px] text-muted-foreground uppercase font-black tracking-wider block">Shift Summary</span>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-bold">
                  <div className="p-3 bg-secondary/30 border border-border rounded-2xl">
                    <span className="text-muted-foreground block text-[9px] uppercase">Orders</span>
                    <span className="text-foreground">{salesSummary.totalOrders}</span>
                  </div>
                  <div className="p-3 bg-secondary/30 border border-border rounded-2xl">
                    <span className="text-muted-foreground block text-[9px] uppercase">Total Rev</span>
                    <span className="text-foreground">Rs. {(salesSummary.cashSales + salesSummary.onlineSales).toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-secondary/30 border border-border rounded-2xl">
                    <span className="text-muted-foreground block text-[9px] uppercase">Cash Sales</span>
                    <span className="text-foreground">Rs. {salesSummary.cashSales.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-secondary/30 border border-border rounded-2xl">
                    <span className="text-muted-foreground block text-[9px] uppercase">Discounts</span>
                    <span className="text-foreground">Rs. {salesSummary.discounts.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Shortcuts Modal */}
      {showShortcuts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setShowShortcuts(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative w-full max-w-lg bg-card border border-border shadow-2xl rounded-[2.5rem] p-8"
          >
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <Keyboard className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-black uppercase tracking-wider text-foreground">Keyboard Shortcuts</h2>
                <p className="text-sm font-bold text-muted-foreground">Boost your workflow</p>
              </div>
            </div>

            <div className="space-y-4">
              {[
                { key: "F2", desc: "Search transactions" },
                { key: "F4", desc: "Cash drop / Pay in" },
                { key: "F5", desc: "Refresh data" },
                { key: "F6", desc: "Print Z-Report" },
                { key: "F8", desc: "End current shift" },
                { key: "CTRL + /", desc: "Show this popup" },
                { key: "ESC", desc: "Close any modal" },
              ].map((s, i) => (
                <div key={i} className="flex justify-between items-center p-3 bg-secondary/20 rounded-2xl border border-border">
                  <span className="font-bold text-sm text-foreground">{s.desc}</span>
                  <kbd className="px-3 py-1.5 bg-background border border-border rounded-xl text-xs font-black shadow-sm uppercase tracking-wider">{s.key}</kbd>
                </div>
              ))}
            </div>

            <div className="mt-8">
              <button
                onClick={() => setShowShortcuts(false)}
                className="w-full h-12 bg-primary text-primary-foreground font-black uppercase text-sm rounded-2xl hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}
