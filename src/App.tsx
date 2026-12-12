import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DataProvider } from './data/store';
import { AuthProvider } from './auth/AuthProvider';
import { Users } from './pages/Users';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { Call } from './pages/Call';
import { Assets } from './pages/Assets';
import { AssetDetail } from './pages/AssetDetail';
import { Availability } from './pages/Availability';
import { ExceptionDetail, Exceptions } from './pages/Exceptions';
import { Field } from './pages/Field';
import { Standards } from './pages/Standards';
import { Customers } from './pages/Customers';
import { CustomerDetail } from './pages/CustomerDetail';
import { Rentals } from './pages/Rentals';
import { Dispatch } from './pages/Dispatch';
import { Transfers } from './pages/Transfers';
import { Alerts } from './pages/Alerts';
import { Activity } from './pages/Activity';
import { Sla } from './pages/Sla';

export function App() {
  return (
    <AuthProvider>
      {(mode, expire) => (
    <DataProvider mode={mode} onUnauthorized={expire}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="assets" element={<Assets />} />
            <Route path="assets/:id" element={<AssetDetail />} />
            <Route path="availability" element={<Availability />} />
            <Route path="exceptions" element={<Exceptions />} />
            <Route path="exceptions/:id" element={<ExceptionDetail />} />
            <Route path="call" element={<Call />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerDetail />} />
            <Route path="rentals" element={<Rentals />} />
            <Route path="dispatch" element={<Dispatch />} />
            <Route path="transfers" element={<Transfers />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="sla" element={<Sla />} />
            <Route path="activity" element={<Activity />} />
            <Route path="field" element={<Field />} />
            <Route path="admin/users" element={<Users />} />
            <Route path="standards" element={<Standards />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </DataProvider>
      )}
    </AuthProvider>
  );
}
