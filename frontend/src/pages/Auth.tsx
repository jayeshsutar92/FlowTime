import React, { useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import api, { ensureCsrfCookie } from "../services/api";
import { useAuth } from "../contexts/AuthContext";

type AuthView = "login" | "signup" | "forgot_password" | "reset_password" | "otp_login";

interface ApiErrorPayload {
  error?: unknown;
  detail?: unknown;
  details?: unknown;
  data?: unknown;
  message?: unknown;
}

interface LoginResponseData {
  data?: {
    access?: string;
    refresh?: string;
    is_admin?: boolean;
  };
}

const stringifyErrorValue = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map(stringifyErrorValue).filter(Boolean).join(" ");
  }
  if (value && typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    if (typeof objectValue.message === "string") return objectValue.message;
    if (typeof objectValue.detail === "string") return objectValue.detail;
    if (typeof objectValue.code === "string") return objectValue.code;
    return Object.values(objectValue).map(stringifyErrorValue).filter(Boolean).join(" ");
  }
  return "";
};

export default function Auth() {
  const [view, setView] = useState<AuthView>("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const { login } = useAuth();

  const switchView = (nextView: AuthView) => {
    setError(null);
    setMessage(null);
    setView(nextView);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await api.post<LoginResponseData>("/login/", {
        identifier: identifier.trim(),
        password,
      });
      if (!data?.data?.access || !data?.data?.refresh) {
        setError("Unexpected login response from server. Please try again.");
        return;
      }
      login(data.data.access, data.data.refresh, data.data.is_admin);
      navigate("/timer");
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cleanIdentifier = identifier.trim();
      await api.post("/signup/", { identifier: cleanIdentifier, password });
      const { data } = await api.post<LoginResponseData>("/login/", {
        identifier: cleanIdentifier,
        password,
      });
      if (!data?.data?.access || !data?.data?.refresh) {
        setError("Account created, but automatic sign-in failed. Please sign in manually.");
        setView("login");
        return;
      }
      login(data.data.access, data.data.refresh, data.data.is_admin);
      navigate("/timer");
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) {
      setError("Please enter your email address or username.");
      return;
    }

    setLoading(true);
    try {
      await ensureCsrfCookie();
      await api.post("/forgot-password/", { identifier: cleanIdentifier });
      setIdentifier(cleanIdentifier);
      setOtp("");
      setNewPassword("");
      setMessage(
        "If an account exists, a 6-digit reset OTP has been sent to your registered email. Please check your inbox and spam folder."
      );
      setView("reset_password");
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const cleanIdentifier = identifier.trim();
    const cleanOtp = otp.trim();
    if (!cleanIdentifier) {
      setError("Please enter your email address or username.");
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter the 6-digit numeric OTP from your email.");
      return;
    }
    if (!newPassword) {
      setError("Please enter a new password.");
      return;
    }

    setLoading(true);
    try {
      await ensureCsrfCookie();
      await api.post("/reset-password/", {
        identifier: cleanIdentifier,
        otp: cleanOtp,
        new_password: newPassword,
      });
      setMessage("Password reset successful. You can now sign in with your new password.");
      setView("login");
      setPassword("");
      setOtp("");
      setNewPassword("");
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) {
      setError("Please enter your email address or username.");
      return;
    }

    setLoading(true);
    try {
      await ensureCsrfCookie();
      await api.post("/send-login-otp/", { identifier: cleanIdentifier });
      setIdentifier(cleanIdentifier);
      setOtp("");
      setMessage(
        "If an account exists, a 6-digit login OTP has been sent to your registered email. Please check your inbox and spam folder."
      );
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleOtpLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanIdentifier = identifier.trim();
    const cleanOtp = otp.trim();
    if (!cleanIdentifier) {
      setError("Please enter your email address or username.");
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter the 6-digit numeric OTP from your email.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post<LoginResponseData>("/login/", {
        identifier: cleanIdentifier,
        otp: cleanOtp,
      });
      if (!data?.data?.access || !data?.data?.refresh) {
        setError("Unexpected login response from server. Please try again.");
        return;
      }
      login(data.data.access, data.data.refresh, data.data.is_admin);
      navigate("/timer");
    } catch (err: unknown) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleError = (err: unknown) => {
    if (axios.isAxiosError<ApiErrorPayload>(err)) {
      if (!err.response) {
        setError("Network error. Please check your connection and try again.");
        return;
      }
      const status = err.response.status;
      const data = err.response.data;

      if (status === 429) {
        const throttleMsg = stringifyErrorValue(data?.detail || data?.error || data?.message);
        setError(throttleMsg || "Too many requests. Please wait a moment before trying again.");
        return;
      }

      if (data?.error) {
        setError(stringifyErrorValue(data.error));
        return;
      }
      if (data?.detail) {
        setError(stringifyErrorValue(data.detail));
        return;
      }
      if (data?.details) {
        setError(stringifyErrorValue(data.details));
        return;
      }
      if (data?.data) {
        setError(stringifyErrorValue(data.data));
        return;
      }
      if (data?.message) {
        setError(stringifyErrorValue(data.message));
        return;
      }
      if (status >= 500) {
        setError("Server error while processing your request. Please try again later.");
        return;
      }
    }
    if (err instanceof Error && err.message) {
      setError(err.message);
      return;
    }
    setError("An error occurred. Please try again.");
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-background mesh-bg">
      <div className="max-w-md w-full glass-card p-10 rounded-3xl z-10 relative">
        <h2 className="text-3xl font-bold text-center mb-2 tracking-tight text-white">
          {view === "login" && "Welcome back"}
          {view === "signup" && "Create account"}
          {view === "forgot_password" && "Forgot Password"}
          {view === "reset_password" && "Reset Password"}
          {view === "otp_login" && "Login with OTP"}
        </h2>
        <p className="text-on-surface-variant text-center mb-8 text-sm">
          {view === "login" && "Enter your details to access your focus hub."}
          {view === "signup" && "Start your deep work journey."}
          {view === "forgot_password" && "Enter your email to receive a reset code."}
          {view === "reset_password" && "Enter the 6-digit OTP from your email and a new password."}
          {view === "otp_login" && "Login without a password using an OTP."}
        </p>

        {error && (
          <div className="bg-error/10 border border-error/20 text-error p-3 rounded-lg mb-6 text-sm" role="alert">
            {error}
          </div>
        )}

        {message && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 p-3 rounded-lg mb-6 text-sm" role="status">
            {message}
          </div>
        )}

        {view === "login" && (
          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Email or Username</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Password</label>
                <button type="button" onClick={() => switchView("forgot_password")} className="text-primary text-xs hover:underline">Forgot?</button>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2563EB] hover:bg-blue-500 text-white py-3.5 rounded-xl font-medium shadow-[0_4px_20px_rgba(37,99,235,0.2)] transition-colors flex justify-center items-center"
            >
              {loading ? <span className="animate-spin h-5 w-5 border-2 border-white/20 border-t-white rounded-full"></span> : "Sign In"}
            </button>
            <div className="text-center flex flex-col gap-2">
              <button type="button" onClick={() => switchView("otp_login")} className="text-on-surface-variant text-sm hover:text-white transition-colors">
                Login with OTP instead
              </button>
              <p className="text-on-surface-variant text-sm">
                Don't have an account? <button type="button" onClick={() => switchView("signup")} className="text-primary hover:underline font-medium">Sign up</button>
              </p>
            </div>
          </form>
        )}

        {view === "signup" && (
          <form onSubmit={handleSignup} className="space-y-6">
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Email or Username</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2563EB] hover:bg-blue-500 text-white py-3.5 rounded-xl font-medium shadow-[0_4px_20px_rgba(37,99,235,0.2)] transition-colors flex justify-center items-center"
            >
              {loading ? <span className="animate-spin h-5 w-5 border-2 border-white/20 border-t-white rounded-full"></span> : "Sign Up"}
            </button>
            <p className="text-center text-on-surface-variant text-sm">
              Already have an account? <button type="button" onClick={() => switchView("login")} className="text-primary hover:underline font-medium">Sign in</button>
            </p>
          </form>
        )}

        {view === "forgot_password" && (
          <form onSubmit={handleForgotPassword} className="space-y-6">
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Email or Username</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="you@example.com"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2563EB] hover:bg-blue-500 text-white py-3.5 rounded-xl font-medium shadow-[0_4px_20px_rgba(37,99,235,0.2)] transition-colors flex justify-center items-center"
            >
              {loading ? <span className="animate-spin h-5 w-5 border-2 border-white/20 border-t-white rounded-full"></span> : "Send OTP"}
            </button>
            <div className="text-center flex flex-col gap-2">
              <button type="button" onClick={() => switchView("reset_password")} className="text-primary text-sm hover:underline">
                Already have an OTP?
              </button>
              <button type="button" onClick={() => switchView("login")} className="text-on-surface-variant text-sm hover:text-white transition-colors">
                Back to Login
              </button>
            </div>
          </form>
        )}

        {view === "reset_password" && (
          <form onSubmit={handleResetPassword} className="space-y-6">
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Email or Username</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">6-Digit OTP</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="123456"
              />
            </div>
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">New Password</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2563EB] hover:bg-blue-500 text-white py-3.5 rounded-xl font-medium shadow-[0_4px_20px_rgba(37,99,235,0.2)] transition-colors flex justify-center items-center"
            >
              {loading ? <span className="animate-spin h-5 w-5 border-2 border-white/20 border-t-white rounded-full"></span> : "Reset Password"}
            </button>
            <div className="text-center flex flex-col gap-2">
              <button type="button" onClick={() => switchView("forgot_password")} className="text-primary text-sm hover:underline">
                Resend OTP
              </button>
              <button type="button" onClick={() => switchView("login")} className="w-full text-center text-on-surface-variant text-sm hover:text-white transition-colors">
                Back to Login
              </button>
            </div>
          </form>
        )}

        {view === "otp_login" && (
          <form className="space-y-6">
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">Email or Username</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="flex-1 bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                  placeholder="you@example.com"
                />
                <button
                  type="button"
                  onClick={handleRequestOtpLogin}
                  disabled={loading || !identifier.trim()}
                  className="bg-[#1E2638] hover:bg-[#2A344A] text-white px-4 py-3 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                >
                  Get OTP
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-on-surface-variant font-label-sm text-xs tracking-widest uppercase">OTP</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="w-full bg-[#0F141F] border border-white/10 rounded-xl px-4 py-3 text-white focus:border-primary transition-all outline-none"
                placeholder="123456"
              />
            </div>
            <button
              type="button"
              onClick={handleOtpLoginSubmit}
              disabled={loading || !otp.trim() || !identifier.trim()}
              className="w-full bg-[#2563EB] hover:bg-blue-500 text-white py-3.5 rounded-xl font-medium shadow-[0_4px_20px_rgba(37,99,235,0.2)] transition-colors flex justify-center items-center"
            >
              {loading ? <span className="animate-spin h-5 w-5 border-2 border-white/20 border-t-white rounded-full"></span> : "Sign In with OTP"}
            </button>
            <button type="button" onClick={() => switchView("login")} className="w-full text-center text-on-surface-variant text-sm hover:text-white transition-colors">
              Login with Password instead
            </button>
          </form>
        )}

      </div>
    </div>
  );
}
