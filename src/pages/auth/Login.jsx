import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserOutlined,
  LockOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../context/AuthContext.jsx';

const INPUT_CLASS = 'w-full h-[44px] pl-10 pr-3 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-800 placeholder-gray-400 transition-colors focus:outline-none focus:bg-white focus:border-[#FF5F03] focus:ring-2 focus:ring-[#FF5F03]/15 disabled:opacity-60';
const LABEL_CLASS = 'block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1.5';

const Field = ({ label, icon, children }) => (
  <div>
    <label className={LABEL_CLASS}>{label}</label>
    <div className="relative">
      <span className="absolute inset-y-0 left-3.5 flex items-center text-gray-400 text-[15px] pointer-events-none">{icon}</span>
      {children}
    </div>
  </div>
);

const Notice = ({ tone = 'error', children }) => {
  const styles = {
    error: 'bg-red-50 border-red-100 text-red-600',
    info: 'bg-amber-50 border-amber-100 text-amber-700',
  };
  const Icon = tone === 'info' ? ClockCircleOutlined : ExclamationCircleOutlined;
  return (
    <motion.div
      className={`mb-4 border px-3 py-2.5 rounded-lg flex items-start gap-2 text-xs ${styles[tone]}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
    >
      <Icon className="shrink-0 text-sm mt-px" />
      <span>{children}</span>
    </motion.div>
  );
};

const PasswordToggle = ({ shown, onToggle }) => (
  <button
    type="button"
    tabIndex={-1}
    aria-label={shown ? 'Hide password' : 'Show password'}
    onClick={onToggle}
    className="absolute inset-y-0 right-3 flex items-center text-gray-400 hover:text-gray-600 bg-transparent border-0 cursor-pointer"
  >
    {shown ? <EyeInvisibleOutlined className="text-[15px]" /> : <EyeOutlined className="text-[15px]" />}
  </button>
);

const HIGHLIGHTS = [
  'Sales, purchase, stock and dispatch in one place',
  'Access set up automatically for your role',
  'Company and branch wise reporting',
];

const Login = () => {
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [signIn, setSignIn] = useState({ email: '', password: '' });

  const handleSignIn = async (event) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    setPending(false);
    try {
      const result = await login(signIn.email, signIn.password);
      if (!result.success) {
        if (/waiting for administrator approval/i.test(result.error || '')) setPending(true);
        else setError(result.error || 'Login failed. Please try again.');
      }
    } catch {
      setError('An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const onSignInChange = (event) => {
    setSignIn((prev) => ({ ...prev, [event.target.name]: event.target.value }));
    if (error) setError('');
    if (pending) setPending(false);
  };

  return (
    <div className="min-h-screen flex bg-white">
      {/* Brand panel */}
      <div
        className="hidden lg:flex lg:w-[46%] xl:w-[50%] flex-col justify-between p-12 text-white relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #0f2b5b 0%, #193d78 60%, #25518b 100%)' }}
      >
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-white/5" />
        <div className="absolute -bottom-32 -left-20 w-96 h-96 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-3">
          <div className="bg-white rounded-xl p-2 shadow-lg">
            <img src="/logo1.jpeg" alt="BDMTILES" className="w-12 h-12 object-contain" />
          </div>
          <span className="text-xl font-bold tracking-wide">BDM<span className="text-[#FF8534]">TILES</span></span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight mb-3">Run every branch from one portal.</h2>
          <p className="text-blue-100 text-sm leading-relaxed mb-8">
            Tiles, granite, marble and building materials. Orders, stock, collections and people, organised by company and branch.
          </p>
          <ul className="space-y-3 list-none p-0 m-0">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-blue-50">
                <CheckCircleOutlined className="text-[#FF8534]" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-200 m-0">
          © {new Date().getFullYear()} BDM GRANIMARMO PRIVATE LIMITED. All rights reserved.
        </p>
      </div>

      {/* Form panel */}
      <div className="flex-1 flex items-center justify-center px-5 py-10 bg-gray-50/40">
        <motion.div
          className="w-full max-w-[440px]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="flex flex-col items-center mb-6 lg:hidden">
            <div className="bg-white rounded-xl p-2.5 shadow-md border border-gray-100 mb-2">
              <img src="/logo1.jpeg" alt="BDMTILES" className="w-14 h-14 object-contain" />
            </div>
            <h1 className="text-lg font-bold text-gray-900 m-0">BDMTILES</h1>
          </div>

          <div className="bg-white rounded-2xl shadow-[0_8px_40px_rgba(15,43,91,0.08)] border border-gray-100 overflow-hidden">
            <div className="h-[3px] w-full bg-gradient-to-r from-[#FF5F03] via-[#ff8534] to-[#FF5F03]" />

            <div className="px-8 pt-7 pb-7">
              <AnimatePresence mode="wait">
                {error && <Notice key="error">{error}</Notice>}
                {pending && (
                  <Notice key="pending" tone="info">
                    Your account is waiting for administrator approval. You can sign in once it is approved.
                  </Notice>
                )}
              </AnimatePresence>

              <h2 className="text-xl font-bold text-gray-900 mb-1">Welcome back</h2>
              <p className="text-xs text-gray-400 mb-5">
                Sign in with the email and password given to you by your administrator.
              </p>
              <form onSubmit={handleSignIn} className="space-y-4">
                <Field label="Email or username" icon={<UserOutlined />}>
                  <input
                    name="email" type="text" required autoComplete="username"
                    className={INPUT_CLASS} placeholder="Enter email or username"
                    value={signIn.email} onChange={onSignInChange} disabled={loading}
                  />
                </Field>
                <Field label="Password" icon={<LockOutlined />}>
                  <input
                    name="password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password"
                    className={`${INPUT_CLASS} pr-10`} placeholder="Enter your password"
                    value={signIn.password} onChange={onSignInChange} disabled={loading}
                  />
                  <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
                </Field>
                <div className="flex justify-end -mt-1">
                  <Link to="/forgot-password" className="text-xs font-medium text-[#FF5F03] hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <button
                  type="submit"
                  disabled={loading || !signIn.email || !signIn.password}
                  className="w-full h-[44px] rounded-lg font-semibold text-white text-sm bg-[#FF5F03] hover:bg-[#e65500] active:bg-[#cc4b00] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-md shadow-[#FF5F03]/20 border-0 cursor-pointer"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2"><LoadingOutlined /> Signing in...</span>
                  ) : 'Sign in'}
                </button>
              </form>
            </div>
          </div>

          <p className="text-center text-gray-400 text-[10px] mt-5 lg:hidden">
            © {new Date().getFullYear()} BDM GRANIMARMO PRIVATE LIMITED
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
