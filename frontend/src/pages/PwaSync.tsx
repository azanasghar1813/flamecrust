import { useState, useEffect, useCallback } from "react";
import {
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  RotateCcw,
  UploadCloud,
  ShieldCheck,
  Server,
  X,
  Lock
} from "lucide-react";
import { cloudSyncApi, type PwaSyncStatus } from "../api/cloudSyncApi";
import { toast } from "../store/toastStore";

const formatRs = (val: number) =>
  `Rs. ${Number(val || 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;

const formatDateTime = (iso: string | null) => {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
};

export default function PwaSync() {
  const [status, setStatus] = useState<PwaSyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingToday, setSyncingToday] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [clearing, setClearing] = useState(false);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await cloudSyncApi.getStatus();
      setStatus(data);
    } catch {
      if (!silent) toast.error("Error", "Failed to load PWA sync status");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    const timer = setInterval(() => loadStatus(true), 15000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  const handleSyncToday = async () => {
    setSyncingToday(true);
    try {
      const res = await cloudSyncApi.syncNow();
      setStatus(res.data);
      if (res.success) {
        toast.success("Synced", "Today's sales & expenses synced to PWA");
      } else {
        toast.error("Sync Failed", res.data?.lastError || "Could not reach PWA server");
      }
    } catch {
      toast.error("Sync Failed", "Unable to trigger sync");
    } finally {
      setSyncingToday(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await cloudSyncApi.syncAll();
      setStatus(res.data);
      if (res.success) {
        const extra = res.backfilled.length > 0 ? ` + ${res.backfilled.length} past day(s)` : "";
        toast.success("Full Sync Complete", `Today${extra} synced to PWA`);
      } else {
        toast.error("Sync Failed", res.data?.lastError || "Check internet connection");
      }
    } catch {
      toast.error("Sync Failed", "Unable to run full sync");
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRequeue = async () => {
    try {
      const data = await cloudSyncApi.requeue30Days();
      setStatus(data);
      toast.success("Queue Refreshed", "Past 30 days queued for sync");
    } catch {
      toast.error("Error", "Failed to requeue past 30 days");
    }
  };

  const handleClearQueueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) {
      toast.error("PIN Required", "Enter Manager/Admin PIN to clear queue");
      return;
    }
    setClearing(true);
    try {
      const data = await cloudSyncApi.clearQueue(pinInput.trim());
      setStatus(data);
      setPinModalOpen(false);
      setPinInput("");
      toast.success("Queue Cleared", "Pending queue & sync logs cleared");
    } catch (err: any) {
      const msg = err?.response?.data?.error || "Invalid PIN";
      toast.error("Denied", msg);
    } finally {
      setClearing(false);
    }
  };

  const isFailed = status?.lastAttemptStatus === "FAILED";
  const isSuccess = status?.lastAttemptStatus === "SUCCESS";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-card border border-border/60 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
            <Cloud className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight">PWA Cloud Sync</h1>
              {status && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${isSuccess
                      ? "bg-emerald-500/15 text-emerald-600 border border-emerald-500/30"
                      : isFailed
                        ? "bg-rose-500/15 text-rose-600 border border-rose-500/30"
                        : "bg-amber-500/15 text-amber-600 border border-amber-500/30"
                    }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isSuccess ? "bg-emerald-500" : isFailed ? "bg-rose-500" : "bg-amber-500"
                      }`}
                  />
                  {isSuccess ? "Connected & Synced" : isFailed ? "Last Sync Failed" : "Idle"}
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Live sync monitor for{" "}
              <span className="font-medium text-foreground">
                {status?.targetUrl || "https://flamecrust.corevex.tech/api/sync"}
              </span>
              {status?.deviceName ? ` • ${status.deviceName}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-sm font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleSyncToday}
            disabled={syncingToday || syncingAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-50"
          >
            <UploadCloud className={`h-4 w-4 ${syncingToday ? "animate-pulse" : ""}`} />
            {syncingToday ? "Syncing..." : "Sync Today"}
          </button>
          <button
            onClick={handleSyncAll}
            disabled={syncingToday || syncingAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold shadow-sm transition-colors disabled:opacity-50"
          >
            <RotateCcw className={`h-4 w-4 ${syncingAll ? "animate-spin" : ""}`} />
            {syncingAll ? "Syncing 30d..." : "Sync All (30 Days)"}
          </button>
        </div>
      </div>

      {/* Failure Reason Alert */}
      {status?.lastError && (
        <div className="flex items-start gap-3 bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 rounded-2xl p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold">Last Sync Failure Reason</p>
            <p className="mt-0.5 opacity-90">{status.lastError}</p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border/60 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Last Successful Sync</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-3 text-lg font-bold text-foreground">
            {formatDateTime(status?.lastSuccessAt ?? null)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {status?.lastSuccessDate ? `Business Date: ${status.lastSuccessDate}` : "No successful sync recorded yet"}
          </div>
        </div>

        <div className="bg-card border border-border/60 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Last Attempt</span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <div className="mt-3 text-lg font-bold text-foreground">
            {status?.lastAttemptStatus || "IDLE"}
          </div>
          <div className="mt-1 text-xs text-muted-foreground truncate">
            {status?.lastAttemptAt ? formatDateTime(status.lastAttemptAt) : "Waiting for first sync"}
          </div>
        </div>

        <div className="bg-card border border-border/60 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Pending Queue</span>
            <UploadCloud className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 text-2xl font-bold text-foreground">
            {status?.pendingCount ?? 0} days
            <span className="text-sm font-semibold text-muted-foreground ml-2">
              ({status?.pendingOrdersCount ?? 0} orders)
            </span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {status?.syncedOrdersCount ?? 0} orders synced • {status?.backfilledCount ?? 0} days backfilled
          </div>
        </div>

        <div className="bg-card border border-border/60 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold uppercase tracking-wider">
            <span>Auto-Sync Schedule</span>
            <Server className="h-4 w-4 text-purple-500" />
          </div>
          <div className="mt-3 text-lg font-bold text-foreground">
            {status?.configured ? "Active (Every 2 min)" : "Not Configured"}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            + Instant 1.5s sync on order/expense change
          </div>
        </div>
      </div>

      {/* Pending Queue + Actions */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-5 border-b border-border/50">
          <div>
            <h2 className="text-lg font-bold">Pending Sync Queue</h2>
            <p className="text-xs text-muted-foreground">
              Today&apos;s unsynced changes and past 30 days awaiting cloud upload
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleRequeue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Re-queue 30 Days
            </button>
            <button
              onClick={() => setPinModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 border border-rose-500/25 text-xs font-semibold transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Queue (PIN)
            </button>
          </div>
        </div>

        {!status || status.pendingQueue.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            <ShieldCheck className="h-8 w-8 mx-auto mb-2 text-emerald-500 opacity-80" />
            All caught up! No pending days in the sync queue.
          </div>
        ) : (
          <div className="divide-y divide-border/50 max-h-64 overflow-y-auto">
            {status.pendingQueue.map((item) => (
              <div
                key={`${item.type}-${item.business_date}`}
                className="flex items-center justify-between px-5 py-3 text-sm hover:bg-muted/30"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${item.type === "TODAY"
                        ? "bg-emerald-500/15 text-emerald-600"
                        : "bg-amber-500/15 text-amber-600"
                      }`}
                  >
                    {item.type}
                  </span>
                  <span className="font-semibold">{item.business_date}</span>
                </div>
                <div className="flex items-center gap-6 text-xs text-muted-foreground">
                  <span>{item.total_orders} orders</span>
                  <span>Exp: {formatRs(item.daily_expenses)}</span>
                  <span className="font-bold text-foreground text-sm">{formatRs(item.total_sales)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sync Activity Log */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-5 border-b border-border/50 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Recent Sync Activity</h2>
            <p className="text-xs text-muted-foreground">Last 30 cloud sync attempts & diagnostics</p>
          </div>
        </div>
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground sticky top-0">
              <tr>
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Business Date</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Sales / Orders</th>
                <th className="px-5 py-3">Speed</th>
                <th className="px-5 py-3">Details / Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {!status || status.recentLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                    No sync attempts recorded yet. Click &quot;Sync All (30 Days)&quot; to start.
                  </td>
                </tr>
              ) : (
                status.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20">
                    <td className="px-5 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-5 py-3 font-medium whitespace-nowrap">{log.business_date}</td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${log.status === "SUCCESS"
                            ? "bg-emerald-500/15 text-emerald-600"
                            : "bg-rose-500/15 text-rose-600"
                          }`}
                      >
                        {log.status}
                        {log.http_status ? ` (${log.http_status})` : ""}
                      </span>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span className="font-semibold">{formatRs(log.total_sales)}</span>
                      <span className="text-xs text-muted-foreground ml-1.5">({log.total_orders})</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {log.duration_ms} ms
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground max-w-xs truncate">
                      {log.error_message || "Uploaded to Cloud"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clear Queue PIN Modal */}
      {pinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Clear Sync Queue</h3>
                  <p className="text-xs text-muted-foreground">Owner / Manager PIN required</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setPinModalOpen(false);
                  setPinInput("");
                }}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleClearQueueSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                  Enter Manager / Admin PIN
                </label>
                <input
                  type="password"
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPinModalOpen(false);
                    setPinInput("");
                  }}
                  className="px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={clearing}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {clearing ? "Verifying..." : "Clear Queue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
