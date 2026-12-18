import axios from "axios";
import api from "./api";

export interface AICoachPresetParams {
  name?: string | null;
  work_duration?: number | null;
  break_duration?: number | null;
  total_sessions?: number | null;
  timer_type?: string | null;
}

export interface AICoachDraftPreset {
  name: string;
  work_duration: number;
  break_duration: number;
  total_sessions: number;
  timer_type: string;
}

export interface AICoachClarificationInterrupt {
  type: "clarification";
  question: string;
  missing_fields: string[];
  invalid_fields: string[];
  current_params: AICoachPresetParams;
}

export interface AICoachApprovalInterrupt {
  type: "preset_approval";
  draft_preset: AICoachDraftPreset;
  question: string;
}

export type AICoachInterrupt =
  | AICoachClarificationInterrupt
  | AICoachApprovalInterrupt;

export interface AICoachRequest {
  message: string;
  thread_id?: string;
}

export interface AICoachResumeRequest {
  thread_id: string;
  resume_value: string | boolean | Record<string, unknown>;
}

export interface AICoachResponse {
  thread_id: string;
  status: "completed" | "interrupted";
  interrupt: AICoachInterrupt | null;
  reply: string | null;
}

export async function sendCoachMessage(
  payload: AICoachRequest
): Promise<AICoachResponse> {
  const trimmedMessage = payload.message.trim();
  const trimmedThreadId = payload.thread_id?.trim();

  const requestBody: AICoachRequest = trimmedThreadId
    ? { message: trimmedMessage, thread_id: trimmedThreadId }
    : { message: trimmedMessage };

  const { data } = await api.post<AICoachResponse>("/ai/coach/", requestBody);
  return data;
}

export async function resumeCoachWorkflow(
  payload: AICoachResumeRequest
): Promise<AICoachResponse> {
  const requestBody: AICoachResumeRequest = {
    thread_id: payload.thread_id.trim(),
    resume_value:
      typeof payload.resume_value === "string"
        ? payload.resume_value.trim()
        : payload.resume_value,
  };

  const { data } = await api.post<AICoachResponse>(
    "/ai/coach/resume/",
    requestBody
  );
  return data;
}

export function getAICoachErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return "Something went wrong while contacting Focus Coach. Please try again.";
  }

  if (!error.response) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return "You appear to be offline. Check your internet connection and try again.";
    }
    return "Unable to reach the Focus Coach service. Please check your connection and try again.";
  }

  const { status } = error.response;

  if (status === 400) {
    return "Please check your message or response and try again.";
  }
  if (status === 401) {
    return "Your session has expired. Please sign in again to continue.";
  }
  if (status === 403) {
    return "This conversation thread does not match your signed-in account. Please start a new conversation.";
  }
  if (status === 429) {
    return "You have reached the Focus Coach rate limit (15 requests per minute). Please wait a moment and try again.";
  }
  if (status === 502 || status === 503) {
    return "The AI Focus Coach service is temporarily unavailable. Please try again in a moment.";
  }
  if (status >= 500) {
    return "Focus Coach encountered a temporary server error. Please try again later.";
  }

  return "Unable to complete your Focus Coach request. Please try again.";
}
