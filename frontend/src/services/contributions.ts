import axios from "axios";
import api from "./api";

export type ContributionWeight = "low" | "normal" | "high";

export interface DailyContribution {
  id: number;
  title: string;
  notes: string;
  scheduled_date: string;
  weight: ContributionWeight;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  points: number;
}

export interface FutureDayPlannedSummary {
  planned_count: number;
  has_planned_tasks: boolean;
}

export interface MonthlyContributionsResponse {
  data: DailyContribution[];
  future_days: Record<string, FutureDayPlannedSummary>;
  planned_count: number;
  has_planned_tasks: boolean;
}

export interface ContributionAnalytics {
  total: number;
  completed: number;
  completion_rate: number;
  total_points: number;
  current_streak: number;
  longest_streak: number;
  best_weekday: string | null;
}

export interface DailyContributionsSummary {
  date: string;
  total: number;
  completed: number;
  completion_rate: number;
  contributions: DailyContribution[];
}

const noCacheHeaders = { headers: { "Cache-Control": "no-cache", "Pragma": "no-cache", "Expires": "0" } };

export const getContributions = async () => {
  const { data } = await api.get(`/contributions/?_t=${Date.now()}`, noCacheHeaders);
  return data.data as DailyContribution[];
};

export const getDailyContributions = async (date?: string) => {
  const query = date ? `?date=${date}&_t=${Date.now()}` : `?_t=${Date.now()}`;
  const { data } = await api.get(`/contributions/daily/${query}`, noCacheHeaders);
  return data.data as DailyContributionsSummary;
};

export const getMonthlyContributions = async (year: number, month: number): Promise<MonthlyContributionsResponse> => {
  const { data } = await api.get<MonthlyContributionsResponse>(
    `/contributions/monthly/?year=${year}&month=${month}&_t=${Date.now()}`,
    noCacheHeaders
  );
  return {
    data: Array.isArray(data.data) ? data.data : [],
    future_days: data.future_days ?? {},
    planned_count: data.planned_count ?? 0,
    has_planned_tasks: Boolean(data.has_planned_tasks),
  };
};

export const getContributionHeatmap = async (days: number = 365) => {
  const { data } = await api.get(`/contributions/heatmap/?days=${days}&_t=${Date.now()}`, noCacheHeaders);
  return data.data as Record<string, number>;
};

export const getContributionAnalytics = async () => {
  const { data } = await api.get(`/contributions/analytics/?_t=${Date.now()}`, noCacheHeaders);
  return data.data as ContributionAnalytics;
};

export const createContribution = async (payload: {
  title: string;
  notes?: string;
  scheduled_date: string;
  weight: "low" | "normal" | "high";
}) => {
  const { data } = await api.post("/contributions/", payload);
  return data.data as DailyContribution;
};

export const updateContribution = async (
  id: number,
  payload: Partial<{
    title: string;
    notes: string;
    scheduled_date: string;
    weight: "low" | "normal" | "high";
  }>
) => {
  const { data } = await api.patch(`/contributions/${id}/`, payload);
  return data.data as DailyContribution;
};

export const deleteContribution = async (id: number) => {
  const { data } = await api.delete(`/contributions/${id}/`);
  return data.data;
};

export const markContributionComplete = async (id: number) => {
  const { data } = await api.post(`/contributions/${id}/complete/`);
  return data.data as DailyContribution;
};

export const markContributionUncomplete = async (id: number) => {
  const { data } = await api.post(`/contributions/${id}/uncomplete/`);
  return data.data as DailyContribution;
};

export function getContributionErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return "Unable to update contributions right now. Please try again.";
  }
  if (!error.response) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return "You appear to be offline. Check your connection and try again.";
    }
    return "Unable to reach the server. Please try again.";
  }

  const { status, data } = error.response;
  if (data && typeof data === "object") {
    const payload = data as { error?: unknown; message?: unknown };
    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error;
    }
    if (payload.error && typeof payload.error === "object") {
      const firstValue = Object.values(payload.error as Record<string, unknown>)[0];
      if (Array.isArray(firstValue) && typeof firstValue[0] === "string") {
        return firstValue[0];
      }
      if (typeof firstValue === "string") {
        return firstValue;
      }
    }
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
  }

  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    return "You do not have permission to perform that action.";
  }
  if (status === 400) {
    return "Invalid contribution request.";
  }
  return "Server error while updating contributions. Please try again.";
}
