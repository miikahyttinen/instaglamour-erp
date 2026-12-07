import { Navigate, Outlet } from 'react-router-dom';
import { ACCOUNTANT_HOME, homePath, useIsAccountant, useSignedInPartner } from './SignedInContext';

/** `/` → the signed-in user's start page (Omat / For me, or Laskutus for an accountant). */
export function HomeRedirect() {
  return <Navigate to={homePath(useSignedInPartner())} replace />;
}

/**
 * Layout route around every partner-only page (api-contract "Accountant role"): an accountant is
 * sent to Laskutus before the page renders, so it never calls a forbidden endpoint.
 */
export function PartnerOnly() {
  return useIsAccountant() ? <Navigate to={ACCOUNTANT_HOME} replace /> : <Outlet />;
}
