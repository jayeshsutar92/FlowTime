import axios from "axios";
import api from "./api";

export type PlannedSessionStatus = "planned" | "completed" | "skipped";

export interface PlannedSession {
  id: number;
  planned_date: string;
  title: string;
  work_duration: number;
  break_duration: number;
  total_sessions: number;
  timer_type: string;
  notes: string;
  status: PlannedSessionStatus;
  preset: number | null;
  created_at: string;
  updated_at: string;
}

export interface GetPlansParams {
  date?: string;
  start_date?: string;
  end_date?: string;
}

export interface CreatePlannedSessionPayload {
  planned_date: string;
  title: string;
  work_duration: number;
  break_duration: number;
  total_sessions: number;
  timer_type?: "custom";
  notes?: string;
  status?: PlannedSessionStatus;
  preset?: number | null;
}

export type UpdatePlannedSessionPayload = Partial<CreatePlannedSessionPayload>;

export async function getPlans(
  params?: GetPlansParams
): Promise<PlannedSession[]> {
  const { data } = await api.get<{ data: PlannedSession[] }>("/plans/", {
    params,
  });
  return data.data;
}

export async function createPlan(
  payload: CreatePlannedSessionPayload
): Promise<PlannedSession> {
  const { data } = await api.post<{ data: PlannedSession }>("/plans/", {
    ...payload,
    timer_type: "custom",
  });
  return data.data;
}

export async function updatePlan(
  id: number,
  payload: UpdatePlannedSessionPayload
): Promise<PlannedSession> {
  const { data } = await api.patch<{ data: PlannedSession }>(
    `/plans/${id}/`,
    payload.timer_type !== undefined
      ? { ...payload, timer_type: "custom" }
      : payload
  );
  return data.data;
}

export async function deletePlan(id: number): Promise<void> {
  await api.delete(`/plans/${id}/`);
}

export function getPlanErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return "Unable to update your session plan. Please try again.";
  }
  if (!error.response) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return "You appear to be offline. Check your connection and try again.";
    }
    return "Unable to reach the server. Please try again.";
  }

  const { status, data } = error.response;
  if (status === 400) {
    const details =
      data && typeof data === "object" && "details" in data
        ? (data as { details?: Record<string, unknown> }).details
        : undefined;
    if (details && typeof details === "object") {
      const firstKey = Object.keys(details)[0];
      const firstVal = firstKey ? details[firstKey] : undefined;
      if (Array.isArray(firstVal) && typeof firstVal[0] === "string") {
        return firstVal[0];
      }
      if (typeof firstVal === "string") {
        return firstVal;
      }
    }
    return "Please check your planned date, durations, and session count.";
  }
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 404) {
    return "That planned session could not be found.";
  }
  if (status >= 500) {
    return "Server error while saving your plan. Please try again shortly.";
  }
  return "Request failed. Please try again.";
}
