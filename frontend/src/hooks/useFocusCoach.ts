import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AICoachInterrupt,
  type AICoachResponse,
  getAICoachErrorMessage,
  resumeCoachWorkflow,
  sendCoachMessage,
} from "../services/aiCoach";

const MAX_MESSAGE_LENGTH = 1000;

export type FocusCoachMessageRole = "user" | "coach";

export interface FocusCoachMessage {
  id: string;
  role: FocusCoachMessageRole;
  content: string;
  timestamp: string;
}

export interface UseFocusCoachOptions {
  onPresetCreated?: () => void;
}

export interface UseFocusCoachReturn {
  messages: FocusCoachMessage[];
  threadId: string | null;
  pendingInterrupt: AICoachInterrupt | null;
  isLoading: boolean;
  error: string | null;
  sendMessage: (text: string) => Promise<void>;
  resume: (value: string | boolean) => Promise<void>;
  resetConversation: () => void;
}

let fallbackIdCounter = 0;

function createMessageId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `coach-msg-${Date.now()}-${fallbackIdCounter}`;
}

function buildMessage(
  role: FocusCoachMessageRole,
  content: string
): FocusCoachMessage {
  return {
    id: createMessageId(),
    role,
    content,
    timestamp: new Date().toISOString(),
  };
}

export function useFocusCoach(
  options?: UseFocusCoachOptions
): UseFocusCoachReturn {
  const [messages, setMessages] = useState<FocusCoachMessage[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [pendingInterrupt, setPendingInterrupt] =
    useState<AICoachInterrupt | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const threadIdRef = useRef<string | null>(null);
  const pendingInterruptRef = useRef<AICoachInterrupt | null>(null);
  const onPresetCreatedRef = useRef<(() => void) | undefined>(
    options?.onPresetCreated
  );
  onPresetCreatedRef.current = options?.onPresetCreated;
  const inFlightRef = useRef<boolean>(false);
  const conversationVersionRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const applyCoachResponse = useCallback(
    (
      response: AICoachResponse,
      requestVersion: number,
      wasApprovedPreset = false
    ) => {
      if (
        !isMountedRef.current ||
        requestVersion !== conversationVersionRef.current
      ) {
        return;
      }

      if (response.thread_id) {
        threadIdRef.current = response.thread_id;
        setThreadId(response.thread_id);
      }

      if (response.status === "interrupted" && response.interrupt) {
        pendingInterruptRef.current = response.interrupt;
        setPendingInterrupt(response.interrupt);
        return;
      }

      pendingInterruptRef.current = null;
      setPendingInterrupt(null);
      const replyText = response.reply;
      if (replyText) {
        setMessages((prev) => [...prev, buildMessage("coach", replyText)]);
      }

      if (
        wasApprovedPreset &&
        replyText &&
        !replyText.startsWith("Could not create preset:") &&
        !replyText.startsWith("Preset creation cancelled")
      ) {
        onPresetCreatedRef.current?.();
      }
    },
    []
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setError("Please enter a message before sending.");
        return;
      }
      if (trimmed.length > MAX_MESSAGE_LENGTH) {
        setError(
          `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`
        );
        return;
      }
      if (inFlightRef.current) {
        return;
      }

      const requestVersion = conversationVersionRef.current;
      inFlightRef.current = true;
      setIsLoading(true);
      setError(null);
      pendingInterruptRef.current = null;
      setPendingInterrupt(null);
      setMessages((prev) => [...prev, buildMessage("user", trimmed)]);

      try {
        const activeThreadId = threadIdRef.current;
        const response = await sendCoachMessage(
          activeThreadId
            ? { message: trimmed, thread_id: activeThreadId }
            : { message: trimmed }
        );
        applyCoachResponse(response, requestVersion);
      } catch (err: unknown) {
        if (
          isMountedRef.current &&
          requestVersion === conversationVersionRef.current
        ) {
          setError(getAICoachErrorMessage(err));
        }
      } finally {
        if (requestVersion === conversationVersionRef.current) {
          inFlightRef.current = false;
          if (isMountedRef.current) {
            setIsLoading(false);
          }
        }
      }
    },
    [applyCoachResponse]
  );

  const resume = useCallback(
    async (value: string | boolean) => {
      const activeThreadId = threadIdRef.current;
      if (!activeThreadId) {
        setError("No active Focus Coach conversation to resume.");
        return;
      }

      let normalizedValue: string | boolean = value;
      let displayLabel: string;

      if (typeof value === "string") {
        const trimmed = value.trim();
        if (!trimmed) {
          setError("Please enter a response before continuing.");
          return;
        }
        if (trimmed.length > MAX_MESSAGE_LENGTH) {
          setError(
            `Response must be ${MAX_MESSAGE_LENGTH} characters or fewer.`
          );
          return;
        }
        normalizedValue = trimmed;
        displayLabel = trimmed;
      } else {
        displayLabel = value ? "Approve" : "Cancel";
      }

      if (inFlightRef.current) {
        return;
      }

      const requestVersion = conversationVersionRef.current;
      const wasApprovedPreset =
        pendingInterruptRef.current?.type === "preset_approval" &&
        value === true;
      inFlightRef.current = true;
      setIsLoading(true);
      setError(null);
      setMessages((prev) => [...prev, buildMessage("user", displayLabel)]);

      try {
        const response = await resumeCoachWorkflow({
          thread_id: activeThreadId,
          resume_value: normalizedValue,
        });
        applyCoachResponse(response, requestVersion, wasApprovedPreset);
      } catch (err: unknown) {
        if (
          isMountedRef.current &&
          requestVersion === conversationVersionRef.current
        ) {
          setError(getAICoachErrorMessage(err));
        }
      } finally {
        if (requestVersion === conversationVersionRef.current) {
          inFlightRef.current = false;
          if (isMountedRef.current) {
            setIsLoading(false);
          }
        }
      }
    },
    [applyCoachResponse]
  );

  const resetConversation = useCallback(() => {
    conversationVersionRef.current += 1;
    threadIdRef.current = null;
    pendingInterruptRef.current = null;
    inFlightRef.current = false;
    setMessages([]);
    setThreadId(null);
    setPendingInterrupt(null);
    setIsLoading(false);
    setError(null);
  }, []);

  return {
    messages,
    threadId,
    pendingInterrupt,
    isLoading,
    error,
    sendMessage,
    resume,
    resetConversation,
  };
}
