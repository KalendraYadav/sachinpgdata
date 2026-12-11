import { cn } from '@/lib/utils';

export const inputClass = 'block w-full min-h-11 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-brand-600 disabled:bg-neutral-100';

export function Field({ label, htmlFor, error, hint, required, children }:
  { label: string; htmlFor: string; error?: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-neutral-800">
        {label}{required && <span className="text-red-600" aria-hidden> *</span>}
      </label>
      {children}
      {hint && !error && <p id={`${htmlFor}-hint`} className="text-sm text-neutral-500">{hint}</p>}
      {error && <p id={`${htmlFor}-error`} role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />;
}
export function Textarea({ className, rows = 4, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cn(inputClass, 'min-h-24', className)} {...props} />;
}
export function Select({ className, children, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn(inputClass, className)} {...props}>{children}</select>;
}
