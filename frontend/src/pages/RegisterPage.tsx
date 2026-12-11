import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
  AtSign,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/common/Logo';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { EmeraldSphere3D } from '../components/three/EmeraldSphere3D';
import { GoogleAuthButton } from '../components/common/GoogleAuthButton';
import api from '../services/api';

export const RegisterPage: React.FC = () => {
  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleGoogleSignUp = async () => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      setError('Username must be 3-24 characters (lowercase letters, numbers, or underscores).');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.get<{ available: boolean }>(`/auth/check-username`, {
        params: { username: cleanUsername },
      });
      if (!data.available) {
        setError('That username is already taken.');
        setLoading(false);
        return;
      }
    } catch {
      // Backend might be offline during static preview
    }

    const { error: signUpError, needsVerification } = await signUp({
      email: email.trim(),
      password,
      username: cleanUsername,
      fullName: fullName.trim(),
    });
    setLoading(false);

    if (signUpError) {
      setError(signUpError);
      return;
    }

    setSuccessMsg(
      needsVerification
        ? 'Account created! Please check your email inbox to verify your email address.'
        : 'Account created successfully! Redirecting to ChatSphere...'
    );
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-white emerald-aurora dark:bg-slate-950">
      <div className="absolute right-6 top-6 z-20">
        <ThemeToggle />
      </div>

      <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 items-center gap-8 px-6 py-12 lg:grid-cols-2">
        <div className="hidden flex-col items-start justify-center space-y-6 lg:flex">
          <Logo size="lg" />
          <h1 className="text-4xl font-extrabold tracking-tight text-charcoal dark:text-white">
            Join <span className="text-emerald-600 dark:text-emerald-400">ChatSphere</span>
          </h1>
          <p className="max-w-md text-base leading-relaxed text-charcoal-muted dark:text-slate-400">
            Create your verified identity with Google or email via Firebase Authentication.
          </p>
          <div className="relative h-72 w-full max-w-md">
            <EmeraldSphere3D className="h-full w-full" />
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo size="lg" />
          </div>

          <div className="liquid-glass rounded-3xl p-8">
            <h2 className="text-2xl font-bold text-charcoal dark:text-white">Create your account</h2>
            <p className="mt-1 mb-5 text-sm text-charcoal-muted dark:text-slate-400">
              Sign up with Google or email via Firebase Auth.
            </p>

            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-300/70 bg-red-50/90 p-3.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-300/70 bg-emerald-50/90 p-3.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <GoogleAuthButton
              label="Sign up with Google"
              loading={googleLoading}
              onClick={handleGoogleSignUp}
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
                  Full name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-charcoal-muted" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-10 pr-4 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900/90 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-charcoal dark:text-slate-200">
                  Username
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-charcoal-muted" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="alex_mercer"
                    className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-10 pr-4 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900/90 dark:text-white"
                    required
                  />
                </div>
              </div>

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
                    placeholder="alex@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-10 pr-4 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900/90 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-charcoal dark:text-slate-200">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-charcoal-muted" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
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
                    Creating account...
                  </>
                ) : (
                  'Create account'
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-charcoal-muted dark:text-slate-400">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
