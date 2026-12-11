import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, AlertCircle, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/common/Logo';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { EmeraldSphere3D } from '../components/three/EmeraldSphere3D';
import { GoogleAuthButton } from '../components/common/GoogleAuthButton';

export const LoginPage: React.FC = () => {
  const { signIn, signInWithGoogle, isConfigured } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setLoading(true);
    const { error: authError } = await signIn(email.trim(), password);
    setLoading(false);

    if (authError) {
      setError(authError);
      return;
    }
    navigate('/chat');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    const { error: googleError } = await signInWithGoogle();
    setGoogleLoading(false);

    if (googleError) {
      setError(googleError);
      return;
    }
    navigate('/chat');
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-white emerald-aurora dark:bg-slate-950">
      <div className="absolute right-6 top-6 z-20">
        <ThemeToggle />
      </div>

      <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 items-center gap-8 px-6 py-12 lg:grid-cols-2">
        {/* Left 3D Showcase */}
        <div className="hidden flex-col items-start justify-center space-y-6 lg:flex">
          <Logo size="lg" />
          <h1 className="text-4xl font-extrabold tracking-tight text-charcoal dark:text-white">
            Real-time messaging,{' '}
            <span className="bg-gradient-to-r from-emerald-600 to-emerald-900 bg-clip-text text-transparent dark:from-emerald-400 dark:to-emerald-200">
              engineered for scale.
            </span>
          </h1>
          <p className="max-w-md text-base leading-relaxed text-charcoal-muted dark:text-slate-400">
            Firebase-authenticated 1:1 &amp; group conversations, instant delivery receipts, secure
            file sharing, and multi-instance Socket.IO reliability.
          </p>
          <div className="relative h-72 w-full max-w-md">
            <EmeraldSphere3D className="h-full w-full" />
          </div>
        </div>

        {/* Right Liquid-Glass Auth Card */}
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo size="lg" />
          </div>

          <div className="liquid-glass rounded-3xl p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-charcoal dark:text-white">Welcome back</h2>
              <p className="mt-1 text-sm text-charcoal-muted dark:text-slate-400">
                Sign in with Google or your email to continue.
              </p>
            </div>

            {!isConfigured && (
              <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-amber-300/60 bg-amber-50/90 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Firebase environment variables are not configured yet. Add{' '}
                  <code className="font-semibold">VITE_FIREBASE_API_KEY</code> and{' '}
                  <code className="font-semibold">VITE_FIREBASE_PROJECT_ID</code> to{' '}
                  <code className="font-semibold">frontend/.env</code>.
                </span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-300/70 bg-red-50/90 p-3.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <GoogleAuthButton
              label="Continue with Google"
              loading={googleLoading}
              onClick={handleGoogleSignIn}
            />

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
              <span className="text-xs font-medium uppercase tracking-wider text-charcoal-muted dark:text-slate-400">
                or
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-charcoal dark:text-slate-200">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-charcoal-muted" />
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-10 pr-4 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900/90 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-sm font-medium text-charcoal dark:text-slate-200">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-charcoal-muted" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-10 pr-11 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900/90 dark:text-white"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 rounded-lg p-1 text-charcoal-muted hover:text-charcoal dark:hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-charcoal-muted dark:text-slate-400">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Create account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
