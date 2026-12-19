import { createBrowserRouter, RouterProvider } from 'react-router-dom'

import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary'
import { env } from '@/env'
import { RootLayout } from '@/components/layout/RootLayout'
import { ActivitiesPage } from '@/pages/ActivitiesPage'
import { CartPage } from '@/pages/CartPage'
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage'
import { GalleryPage } from '@/pages/GalleryPage'
import { GoogleCallbackPage } from '@/pages/GoogleCallbackPage'
import { HelpCenterPage } from '@/pages/HelpCenterPage'
import { LandingPage } from '@/pages/LandingPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { PhotoboothPage } from '@/pages/PhotoboothPage'
import { PrivacyPage } from '@/pages/PrivacyPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'
import { RoomPage } from '@/pages/RoomPage'
import { ScrapbookPage } from '@/pages/ScrapbookPage'
import { ScrapbookShelfPage } from '@/pages/ScrapbookShelfPage'
import { ScrapbookTemplatePage } from '@/pages/ScrapbookTemplatePage'
import { ServerDownPage } from '@/pages/ServerDownPage'
import { TermsPage } from '@/pages/TermsPage'
import { VerifyEmailPage } from '@/pages/VerifyEmailPage'

const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    // Catches render crashes from any page below. Replaces the whole layout on purpose:
    // if a page threw, the layout's own assumptions may not hold either.
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <LandingPage /> },
      // Public: half the answers are for people deciding whether to sign up at all,
      // so the footer is where it's reached from.
      { path: '/help', element: <HelpCenterPage /> },
      { path: '/terms', element: <TermsPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },
      // Google sends the tab back here (lib/googleSignIn). Public: it's how you sign in.
      { path: '/auth/google/callback', element: <GoogleCallbackPage /> },
      { path: '/server-unavailable', element: <ServerDownPage /> },
      { path: '/activities', element: <ActivitiesPage /> },
      // Capture and playback are public, so anyone can try the booth before signing up —
      // capture, compose, view and share are entirely client-side, and the login wall
      // sits at printing: guest strips are cached in the browser and only sync to the
      // server (via the cart) once the user has an account.
      { path: '/photobooth', element: <PhotoboothPage /> },
      { path: '/room/:roomId', element: <RoomPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          { path: '/cart', element: <CartPage /> },
          // The gallery holds unlocked strips, which only exist against an account —
          // there is nothing here for a guest to see, so it sits behind the same wall.
          { path: '/gallery', element: <GalleryPage /> },
          // Scrapbooks are built from unlocked strips and saved to the account, so they
          // sit behind the wall like the gallery. Unregistered while the flag is off.
          ...(env.scrapbookEnabled
            ? [
                { path: '/scrapbook', element: <ScrapbookShelfPage /> },
                // Static, so it ranks above `:scrapbookId` — "new" is never an id.
                { path: '/scrapbook/new', element: <ScrapbookTemplatePage /> },
                { path: '/scrapbook/:scrapbookId', element: <ScrapbookPage /> },
              ]
            : []),
          { path: '/profile', element: <ProfilePage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
