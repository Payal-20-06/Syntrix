"use client";

import React, { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  CheckCircle,
  Loader2,
  X
} from "lucide-react";
import {
  confirmPasswordReset,
  fetchAuthProviders,
  loginUser,
  loginWithGoogle,
  registerUser,
  requestPasswordReset,
  type AuthProvidersStatus,
  type UserProfile,
} from "../api";
import { GoogleLogin } from "@react-oauth/google";

export type AuthModalMode = "login" | "signup" | "forgot" | "reset";

interface AuthModalProps {
  initialMode: AuthModalMode;
  initialResetToken?: string;
  googleClientIdConfigured?: boolean;
  onClose: () => void;
  onSuccess: (userData: UserProfile) => void;
}

export function AuthModal({
  initialMode,
  initialResetToken = "",
  googleClientIdConfigured = false,
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersStatus | null>(null);

  // Form State
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [workspaceName, setWorkspaceName] = useState("");
  const [researchRole, setResearchRole] = useState("Academic Researcher");

  useEffect(() => {
    let active = true;
    fetchAuthProviders()
      .then((status) => {
        if (active) setProviders(status);
      })
      .catch(() => {
        if (active) setProviders(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const googleAvailable =
    googleClientIdConfigured && providers?.google_enabled === true;
  const resetEmailAvailable = providers?.password_reset_enabled === true;
  const providerStatusUnavailable = providers === null;

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setStep(1);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleGoogleAuth = async (credential: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const res = await loginWithGoogle({ credential });
      onSuccess(res.user);
    } catch (err: any) {
      setErrorMsg(err?.message || "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === "login") {
        const res = await loginUser({ email, password });
        onSuccess(res.user);
      } else if (mode === "signup") {
        if (step === 1) {
          if (password.length < 8) {
            setErrorMsg("Password must be at least 8 characters.");
            setLoading(false);
            return;
          }
          setStep(2);
          setLoading(false);
          return;
        } else if (step === 2) {
          setStep(3);
          setLoading(false);
          return;
        }
        const res = await registerUser({
          email,
          password,
          first_name: firstName,
          last_name: lastName,
          workspace_name: workspaceName,
          research_domain: researchRole,
        });
        onSuccess(res.user);
      } else if (mode === "forgot") {
        if (!resetEmailAvailable) {
          setErrorMsg("Password reset email delivery is not configured on this server.");
          setLoading(false);
          return;
        }
        const res = await requestPasswordReset(email.trim());
        setSuccessMsg(res.message);
      } else if (mode === "reset") {
        if (resetToken.trim().length < 10) {
          setErrorMsg("Please enter a valid password reset token.");
          setLoading(false);
          return;
        }
        if (password.length < 8) {
          setErrorMsg("New password must be at least 8 characters.");
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg("Passwords do not match.");
          setLoading(false);
          return;
        }
        const res = await confirmPasswordReset(resetToken.trim(), password);
        setSuccessMsg(res.message);
        setPassword("");
        setConfirmPassword("");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not complete request. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      {/* Container - Split Card Exactly Matching Reference Image */}
      <div className="auth-modal-card w-full max-w-4xl h-[620px] bg-[#0c1015] border border-white/10 rounded-[28px] overflow-hidden shadow-2xl flex flex-col md:flex-row relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 text-gray-400 hover:text-white p-2 rounded-full hover:bg-white/5 transition"
        >
          <X size={20} />
        </button>

        {/* LEFT PANEL: Obsidian & Molten Amber Gradient Showcase */}
        <div className="w-full md:w-[48%] h-full bg-gradient-to-br from-[#2b140b] via-[#120b09] to-[#080709] p-8 md:p-10 flex flex-col justify-between border-r border-white/10 relative overflow-hidden">
          {/* Subtle molten amber glow orb behind */}
          <div className="absolute top-10 right-0 w-72 h-72 bg-[#f26b32]/25 rounded-full blur-3xl pointer-events-none" />

          <div>
            <div className="flex items-center gap-2 mb-8">
              <div className="w-7 h-7 rounded-full bg-[#f26b32]/20 border border-[#f26b32]/40 flex items-center justify-center">
                <Sparkles size={14} className="text-[#ff9c66]" />
              </div>
              <span className="font-semibold text-white tracking-wider uppercase text-xs">Syntrix Studio</span>
            </div>

            <h2 className="text-3xl md:text-4xl font-semibold text-white leading-tight mb-3">
              Get Started <br />
              <span className="text-[#ff9c66]">with Syntrix</span>
            </h2>
            <p className="text-xs text-gray-300/80 leading-relaxed max-w-xs">
            Create a workspace for your research questions, papers, and source notes.
            </p>
          </div>

          {/* Stepper Cards from reference screenshot */}
          <div className="grid grid-cols-3 gap-3 my-auto">
            {/* Step 1 */}
            <div
              className={`rounded-2xl p-3 flex flex-col justify-between transition-all ${
                step === 1
                  ? "bg-white text-gray-950 shadow-lg scale-105"
                  : "bg-white/[0.06] text-gray-300 border border-white/[0.08]"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  step === 1 ? "bg-black text-white" : "bg-white/20 text-white"
                }`}
              >
                1
              </div>
              <div className="text-[11px] font-semibold mt-4 leading-tight">
                Sign up your account
              </div>
            </div>

            {/* Step 2 */}
            <div
              className={`rounded-2xl p-3 flex flex-col justify-between transition-all ${
                step === 2
                  ? "bg-white text-gray-950 shadow-lg scale-105"
                  : "bg-white/[0.06] text-gray-300 border border-white/[0.08]"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  step === 2 ? "bg-black text-white" : "bg-white/20 text-white"
                }`}
              >
                2
              </div>
              <div className="text-[11px] font-semibold mt-4 leading-tight">
                Set up your workspace
              </div>
            </div>

            {/* Step 3 */}
            <div
              className={`rounded-2xl p-3 flex flex-col justify-between transition-all ${
                step === 3
                  ? "bg-white text-gray-950 shadow-lg scale-105"
                  : "bg-white/[0.06] text-gray-300 border border-white/[0.08]"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  step === 3 ? "bg-black text-white" : "bg-white/20 text-white"
                }`}
              >
                3
              </div>
              <div className="text-[11px] font-semibold mt-4 leading-tight">
                Set up your profile
              </div>
            </div>
          </div>

          <div className="text-[11px] text-[#ff9c66]/85 flex items-center gap-2">
            <CheckCircle size={14} />
            <span>Your research workspace, in one place</span>
          </div>
        </div>

        {/* RIGHT PANEL: Form Inputs */}
        <div className="w-full md:w-[52%] h-full bg-[#0a0d12] p-8 md:p-10 flex flex-col justify-between overflow-y-auto">
          <div>
            <div className="mb-6">
              <h3 className="text-xl font-semibold text-white">
                {mode === "login"
                  ? "Welcome back"
                  : mode === "signup"
                  ? "Sign Up Account"
                  : mode === "forgot"
                  ? "Reset your password"
                  : "Set a new password"}
              </h3>
              <p className="text-xs text-gray-400 mt-1">
                {mode === "login"
                  ? "Enter your credentials to access your research agent sessions."
                  : mode === "signup"
                  ? "Enter your personal data to create your account."
                  : mode === "forgot"
                  ? "Enter your account email to receive a password reset link."
                  : "Paste your reset token and choose a new password."}
              </p>
            </div>

            {/* Social Logins (login & signup only) */}
            {(mode === "login" || mode === "signup") && (
              <div className="flex justify-center mb-5">
                {googleAvailable ? (
                  <GoogleLogin
                    onSuccess={(credentialResponse) => {
                      if (!credentialResponse.credential) {
                        setErrorMsg("Google did not return an ID token.");
                        return;
                      }
                      handleGoogleAuth(credentialResponse.credential);
                    }}
                    onError={() => {
                      setErrorMsg("Google sign-in failed. Please try again.");
                    }}
                    theme="filled_black"
                    shape="rectangular"
                    text="continue_with"
                    width="300"
                  />
                ) : (
                  <div className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-center text-[11px] text-gray-400">
                    {providerStatusUnavailable
                      ? "Google sign-in is unavailable because server configuration could not be verified."
                      : "Google sign-in is disabled until Google OAuth is configured."}
                  </div>
                )}
              </div>
            )}
            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && step === 1 && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-gray-400 font-medium block mb-1">
                        First Name
                      </label>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="eg. John"
                        className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-400 font-medium block mb-1">
                        Last Name
                      </label>
                      <input
                        type="text"
                        required
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="eg. Francisco"
                        className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="eg. johnfrans@gmail.com"
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-2.5 text-gray-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                    <span className="text-[10px] text-gray-500 block mt-1">
                      Must be at least 8 characters.
                    </span>
                  </div>
                </>
              )}

              {mode === "signup" && step === 2 && (
                <div className="space-y-4 py-2">
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Workspace or Lab Name
                    </label>
                    <input
                      type="text"
                      required
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      placeholder="eg. Stanford BioNLP Lab / DeepResearch Team"
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                    />
                  </div>
                </div>
              )}

              {mode === "signup" && step === 3 && (
                <div className="space-y-4 py-2">
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Primary Research Domain
                    </label>
                    <select
                      value={researchRole}
                      onChange={(e) => setResearchRole(e.target.value)}
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-emerald-400/50"
                    >
                      <option>Machine Learning & GenAI</option>
                      <option>Biomedical & Healthcare</option>
                      <option>Software Systems & Algorithms</option>
                      <option>Economics & Quantitative Finance</option>
                    </select>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/20 text-xs text-emerald-300">
                    Your profile is ready! You will be connected to the Syntrix research suite upon completion.
                  </div>
                </div>
              )}

              {mode === "login" && (
                <>
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="eg. johnfrans@gmail.com"
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] text-gray-400 font-medium block">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-[11px] text-emerald-300 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-2.5 text-gray-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {mode === "forgot" && (
                <>
                  {!resetEmailAvailable && (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                      {providerStatusUnavailable
                        ? "Password reset delivery is unavailable because server configuration could not be verified."
                        : "Reset email is disabled. An administrator must configure backend SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and EMAIL_FROM, then restart the server. For Gmail, use smtp.gmail.com:587 with TLS and an App Password."}
                    </div>
                  )}
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Account Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="eg. researcher@university.edu"
                      disabled={!resetEmailAvailable}
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50 disabled:opacity-50"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="text-gray-400 hover:text-white inline-flex items-center gap-1"
                    >
                      <ArrowLeft size={12} />
                      <span>Back to log in</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="text-emerald-300 hover:underline"
                    >
                      Have a reset token?
                    </button>
                  </div>
                </>
              )}

              {mode === "reset" && (
                <>
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Reset Token
                    </label>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-2.5 text-gray-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-400 font-medium block mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className="w-full bg-[#121620] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400/50"
                    />
                  </div>
                  <div className="text-[11px] pt-1">
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="text-gray-400 hover:text-white inline-flex items-center gap-1"
                    >
                      <ArrowLeft size={12} />
                      <span>Back to log in</span>
                    </button>
                  </div>
                </>
              )}

              {errorMsg && (
                <div role="alert" className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg p-2">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div role="status" className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5 space-y-2">
                  <p>{successMsg}</p>
                  {mode === "reset" && (
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="text-white font-semibold underline"
                    >
                      Continue to Log In
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || (mode === "forgot" && !resetEmailAvailable)}
                className="w-full mt-2 py-2.5 rounded-xl bg-white text-gray-900 font-semibold text-xs hover:bg-gray-100 transition shadow-md active:scale-98 flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {loading && <Loader2 size={13} className="animate-spin" />}
                <span>
                  {mode === "login"
                    ? "Log In"
                    : mode === "signup"
                    ? step === 3
                      ? "Complete Sign Up"
                      : "Continue"
                    : mode === "forgot"
                    ? "Send Reset Link"
                    : "Update Password"}
                </span>
                {!loading && mode === "signup" && step < 3 && <ArrowRight size={13} />}
              </button>
            </form>
          </div>

          {/* Bottom Switcher */}
          <div className="pt-4 text-center text-xs text-gray-400 border-t border-white/5">
            {mode === "signup" ? (
              <p>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="text-white font-medium hover:underline ml-1"
                >
                  Log in
                </button>
              </p>
            ) : (
              <p>
                Don't have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="text-white font-medium hover:underline ml-1"
                >
                  Sign up
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
