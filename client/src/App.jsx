/**
 * App.jsx
 * Root application component defining routes and wrapping providers
 * (BrowserRouter, AuthProvider, CartProvider, ToastProvider) around the sticky Header and pages.
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './AuthContext';
import { CartProvider } from './CartContext';
import Header from './components/Header';
import Home from './pages/Home';
import Restaurant from './pages/Restaurant';
import Cart from './pages/Cart';
import Orders from './pages/Orders';
import OrderStatus from './pages/OrderStatus';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import RequireRole from './components/RequireRole';
import { ToastProvider } from './components/ui';
import StudentHome from './pages/campus/StudentHome';
import RestaurantHome from './pages/campus/RestaurantHome';
import VerifyQueue from './pages/campus/VerifyQueue';
import OrganiserSetup from './pages/campus/OrganiserSetup';
import EventWizard from './pages/campus/EventWizard';
import EventDetail from './pages/campus/EventDetail';
import SponsorDiscovery from './pages/campus/SponsorDiscovery';
import BudgetSetup from './pages/campus/BudgetSetup';
import EventMarketplace from './pages/campus/EventMarketplace';
import ProposalsList from './pages/campus/ProposalsList';
import ProposalPage from './pages/campus/ProposalPage';
import AgreementsList from './pages/campus/AgreementsList';
import AgreementPage from './pages/campus/AgreementPage';
import CampaignAnalytics from './pages/campus/CampaignAnalytics';
import Results from './pages/campus/Results';

// Wraps a page in the role guard
const only = (roles, page) => <RequireRole roles={roles}>{page}</RequireRole>;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <ToastProvider>
          <Header />
          <main className="page">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/restaurant/:id" element={<Restaurant />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/orders/:id" element={<OrderStatus />} />
              <Route path="/login" element={<Login />} />
              <Route path="/dashboard" element={<Dashboard />} />
              {/* Campus Connect sponsorship marketplace */}
              <Route path="/campus/student" element={only(['customer'], <StudentHome />)} />
              <Route path="/campus/student/profile" element={only(['customer'], <OrganiserSetup />)} />
              <Route path="/campus/student/events/new" element={only(['customer'], <EventWizard />)} />
              <Route path="/campus/student/events/:id/edit" element={only(['customer'], <EventWizard />)} />
              <Route path="/campus/sponsors" element={only(['customer'], <SponsorDiscovery />)} />
              <Route path="/campus/restaurant" element={only(['restaurant'], <RestaurantHome />)} />
              <Route path="/campus/restaurant/budget" element={only(['restaurant'], <BudgetSetup />)} />
              <Route path="/campus/events" element={only(['restaurant'], <EventMarketplace />)} />
              <Route path="/campus/events/:id" element={only(['customer', 'restaurant', 'verifier'], <EventDetail />)} />
              <Route path="/campus/proposals" element={only(['customer', 'restaurant'], <ProposalsList />)} />
              <Route path="/campus/proposals/:id" element={only(['customer', 'restaurant'], <ProposalPage />)} />
              <Route path="/campus/agreements" element={only(['customer', 'restaurant'], <AgreementsList />)} />
              <Route path="/campus/agreements/:id" element={only(['customer', 'restaurant'], <AgreementPage />)} />
              <Route path="/campus/campaigns/:id" element={only(['customer', 'restaurant'], <CampaignAnalytics />)} />
              <Route path="/campus/results" element={only(['customer', 'restaurant'], <Results />)} />
              <Route path="/campus/verify" element={only(['verifier'], <VerifyQueue />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          </ToastProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
