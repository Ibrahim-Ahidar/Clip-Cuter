import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { AppProvider } from '@/context/store';
import { Dashboard } from '@/pages/Dashboard';

export default function App() {
  return (
    <AppProvider>
      <TooltipProvider delayDuration={300}>
        <Dashboard />
        <Toaster position="bottom-right" theme="dark" />
      </TooltipProvider>
    </AppProvider>
  );
}
