import { apiClient } from '../api/client'

export interface DashboardShiftSummary {
  isOpen: boolean
  id: string | null
  openingBalance: number
  cashDrops: number
  paidOuts: number
  expectedCashInTill: number
  terminalId: string
  openedAt: string | null
}

export interface DashboardRecentExpense {
  id: string
  category: string
  amount: number
  description: string | null
  expense_date: string
}

export interface DashboardSummary {
  todaySales: number
  ordersCount: number
  preparing: number
  ready: number
  served: number
  paid: number
  unpaid: number
  cancelled: number
  completed: number
  notCompleted: number
  completedSales: number
  aov: number
  customers: number
  fastFood: number
  restaurant: number
  deals: number
  cashInDrawer: number
  todayExpenses?: number
  todayExpensesCount?: number
  monthExpenses?: number
  netAfterExpenses?: number
  recentExpenses?: DashboardRecentExpense[]
  shift?: DashboardShiftSummary
}

export interface DashboardOperations {
  activeCashiers: number
  kitchenQueue: number
  preparing: number
  ready: number
  unpaidOrders: number
}

export interface RevenueAnalytics {
  hour: string
  sales: number
}

export interface PopularProduct {
  id: string
  name: string
  sales: number
}

export interface ActivityFeedItem {
  id: string
  title: string
  type: string
  user: string
  time: string
}

export const dashboardService = {
  getSummary: async (): Promise<{ data: DashboardSummary }> => {
    return apiClient.get('/dashboard/summary')
  },
  
  getOperations: async (): Promise<{ data: DashboardOperations }> => {
    return apiClient.get('/dashboard/operations')
  },
  
  getRevenueAnalytics: async (): Promise<{ data: RevenueAnalytics[] }> => {
    return apiClient.get('/dashboard/revenue')
  },
  
  getPopularProducts: async (): Promise<{ data: PopularProduct[] }> => {
    return apiClient.get('/dashboard/popular')
  },
  
  getActivityFeed: async (limit: number = 10): Promise<{ data: ActivityFeedItem[] }> => {
    return apiClient.get(`/dashboard/activity?limit=${limit}`)
  }
}
