import { toast, type ExternalToast } from "sonner";

// Identical messages update the existing toast. Long operations can reuse
// their loading toast ID when the action succeeds or fails.
export const notify = {
  success(text: string, options?: ExternalToast) {
    toast.success(text, { id: `success:${text}`, dismissible: true, ...options });
  },
  info(text: string) {
    toast.info(text, { id: `info:${text}` });
  },
  warning(text: string) {
    toast.warning(text, { id: `warning:${text}` });
  },
  error(text: string, options?: ExternalToast) {
    toast.error(text, { id: `error:${text}`, dismissible: true, ...options });
  },
  loading: (text: string) => toast.loading(text, { id: `loading:${text}`, dismissible: false }),
};
