import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useGoogleLogin } from '@react-oauth/google';
import { AuthLayout } from './AuthLayout';
import { extractApiError, googleAuth, setStoredToken } from '../../services/api';

const GOOGLE_ENABLED = Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim());

const GoogleContinueButton: React.FC<{
  disabled: boolean;
  onStart: () => void;
  onFinish: () => void;
}> = ({ disabled, onStart, onFinish }) => {
  const navigate = useNavigate();

  const googleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      onStart();
      try {
        const response = await googleAuth(tokenResponse.access_token);
        setStoredToken(response.token);
        toast.success('Signed in with Google');
        navigate('/map');
      } catch (error) {
        toast.error(extractApiError(error, 'Google sign-in failed.'));
      } finally {
        onFinish();
      }
    },
    onError: () => {
      toast.error('Google sign-in was cancelled or failed.');
      onFinish();
    },
  });

  return (
    <button
      type="button"
      onClick={() => googleLogin()}
      disabled={disabled}
      className="w-full h-14 bg-white text-slate-900 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-2xl flex items-center justify-center gap-3 font-bold text-sm shadow-xl shadow-black/25 transition-all duration-200 hover:scale-[1.01] disabled:hover:scale-100"
    >
      <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M5.266 9.765A7.077 7.077 0 0 1 12 4.909c1.69 0 3.218.6 4.418 1.582L19.91 3C17.782 1.145 15.055 0 12 0 7.27 0 3.198 2.698 1.24 6.65l4.026 3.115Z"
        />
        <path
          fill="#34A853"
          d="M16.04 18.013c-1.09.703-2.474 1.078-4.04 1.078a7.077 7.077 0 0 1-6.723-4.823l-4.04 3.067A11.965 11.965 0 0 0 12 24c2.933 0 5.735-1.043 7.834-3l-3.793-2.987Z"
        />
        <path
          fill="#4A90E2"
          d="M19.834 21c2.195-2.048 3.62-5.096 3.62-9 0-.71-.109-1.473-.272-2.182H12v4.637h6.436c-.317 1.559-1.17 2.766-2.395 3.558L19.834 21Z"
        />
        <path
          fill="#FBBC05"
          d="M5.277 14.268A7.12 7.12 0 0 1 4.909 12c0-.782.125-1.533.357-2.235L1.24 6.65A11.934 11.934 0 0 0 0 12c0 1.92.445 3.73 1.237 5.335l4.04-3.067Z"
        />
      </svg>
      <span>{disabled ? 'Signing in...' : 'Continue with Google'}</span>
    </button>
  );
};

export const Login: React.FC = () => {
  const [isLoading, setIsLoading] = useState(false);

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <h2 className="text-2xl font-bold">Welcome to Orbit</h2>
          <p className="text-sm text-white/65 leading-relaxed">
            Sign in instantly with your Google account to explore localized maps, map campus
            shortcuts, and locate friends live.
          </p>
        </div>

        {GOOGLE_ENABLED ? (
          <GoogleContinueButton
            disabled={isLoading}
            onStart={() => setIsLoading(true)}
            onFinish={() => setIsLoading(false)}
          />
        ) : (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 space-y-2 text-left">
            <p className="text-xs font-bold text-amber-200">Google OAuth Client ID Required</p>
            <p className="text-xs text-white/75 leading-relaxed">
              Set <code className="text-blue-300">VITE_GOOGLE_CLIENT_ID</code> in{' '}
              <code className="text-blue-300">frontend/.env</code> (with authorized origin{' '}
              <code className="text-blue-300">http://localhost:5173</code> in Google Cloud Console)
              and restart Vite to enable Google Sign-In.
            </p>
          </div>
        )}

        <p className="text-center text-xs text-white/45 leading-relaxed">
          No separate signup or email verification required. Your Orbit account is created
          automatically on first Google sign-in.
        </p>
      </div>
    </AuthLayout>
  );
};
