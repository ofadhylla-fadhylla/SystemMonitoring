import './globals.css';
import './sims-ui.css';
import SmdShell from '../components/SmdShell';

export const metadata = {
  title: 'System Monitoring Dashboard',
  description: 'Sustainability and compliance system monitoring dashboard',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <SmdShell>{children}</SmdShell>
      </body>
    </html>
  );
}
