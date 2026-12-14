/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthBillingModal } from './components/AuthBillingModal.tsx';
import { BeforeAfterDemo } from './components/BeforeAfterDemo.tsx';
import { ChromeExtensionBanner } from './components/ChromeExtensionBanner.tsx';
import { DevToolsDrawer } from './components/DevToolsDrawer.tsx';
import { FaqSection } from './components/FaqSection.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroDropzone } from './components/HeroDropzone.tsx';
import { HowItWorks } from './components/HowItWorks.tsx';
import { InfoModal } from './components/InfoModal.tsx';
import { Navbar } from './components/Navbar.tsx';
import { PricingSection } from './components/PricingSection.tsx';
import type {
  AuthUser,
  EnvClientConfig,
  InfoModalTopic,
  RecentImageItem,
  UploadedImageInfo,
} from './types/textswap.ts';

export default function App() {
  const [uploadedImage, setUploadedImage] = useState<UploadedImageInfo | null>(
    null
  );
  const [modalTopic, setModalTopic] = useState<InfoModalTopic | null>(null);
  const [creditsAvailable, setCreditsAvailable] = useState(60);
  const [costPerEdit, setCostPerEdit] = useState(20);
  const [fourKCost, setFourKCost] = useState(40);

  // Auth token stays strictly in React memory (never persisted in localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [recentImages, setRecentImages] = useState<RecentImageItem[]>([]);
  const [seedAccounts, setSeedAccounts] = useState<AuthUser[]>([]);
  const [envConfig, setEnvConfig] = useState<EnvClientConfig>({
    appEnv: 'local',
    paymentMode: 'sandbox',
    devToolsEnabled: false,
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'account' | 'billing'>(
    'account'
  );
  const [preselectedPackId, setPreselectedPackId] = useState<string | null>(
    null
  );

  const uploadTriggerRef = useRef<HTMLButtonElement | null>(null);

  const fetchAccountState = useCallback(async (token: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/auth/me', { headers });
      if (!res.ok) return;
      const data = await res.json();

      setAuthUser(data.user ?? null);
      if (typeof data.creditsAvailable === 'number') {
        setCreditsAvailable(data.creditsAvailable);
      }
      if (typeof data.costPerEdit === 'number') {
        setCostPerEdit(data.costPerEdit);
      }
      if (typeof data.fourKCost === 'number') {
        setFourKCost(data.fourKCost);
      }
      if (data.envConfig) {
        setEnvConfig(data.envConfig);
      }
      if (Array.isArray(data.seedAccounts)) {
        setSeedAccounts(data.seedAccounts);
      }
      if (Array.isArray(data.recentImages)) {
        setRecentImages(data.recentImages);
      }
    } catch {
      // Ignore startup error while server initializes
    }
  }, []);

  useEffect(() => {
    void fetchAccountState(authToken);
  }, [authToken, fetchAccountState]);

  useEffect(() => {
    return () => {
      if (uploadedImage?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(uploadedImage.previewUrl);
      }
    };
  }, [uploadedImage]);

  const handleImageLoaded = (info: UploadedImageInfo) => {
    setUploadedImage((prev) => {
      if (prev?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return info;
    });
  };

  const handleClearImage = () => {
    setUploadedImage((prev) => {
      if (prev?.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
  };

  const scrollToUpload = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      uploadTriggerRef.current?.focus();
    }, 250);
  };

  const openAccountModal = (
    tab: 'account' | 'billing',
    packId: string | null = null
  ) => {
    setAuthModalTab(tab);
    setPreselectedPackId(packId);
    setAuthModalOpen(true);
  };

  const handleSwitchSeedAccount = async (email: string) => {
    const res = await fetch('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) return;
    const data = await res.json();
    setAuthToken(data.token);
    setAuthUser(data.user);
    setCreditsAvailable(data.creditsAvailable);
    setRecentImages(data.recentImages ?? []);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F4] text-[#1B1C19]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#1B1C19] focus:text-white focus:rounded-lg focus:text-sm"
      >
        Skip to content
      </a>

      <Navbar
        creditsAvailable={creditsAvailable}
        user={authUser}
        onStartEditingClick={scrollToUpload}
        onOpenAccountModal={(tab) => openAccountModal(tab)}
      />

      <main id="main-content" className="flex-1">
        <HeroDropzone
          uploadedImage={uploadedImage}
          creditsAvailable={creditsAvailable}
          costPerEdit={costPerEdit}
          fourKCost={fourKCost}
          authUser={authUser}
          authToken={authToken}
          recentImages={recentImages}
          onCreditsChange={setCreditsAvailable}
          onRecentImagesChange={setRecentImages}
          onOpenAccountModal={(tab) => openAccountModal(tab)}
          onImageLoaded={handleImageLoaded}
          onClearImage={handleClearImage}
          uploadTriggerRef={uploadTriggerRef}
        />

        <BeforeAfterDemo />

        <HowItWorks />

        <PricingSection
          onTryFreeClick={() => {
            if (!authUser) {
              openAccountModal('account');
            } else {
              scrollToUpload();
            }
          }}
          onSelectCreditPack={(packId) =>
            openAccountModal(authUser ? 'billing' : 'account', packId)
          }
        />

        <FaqSection />

        <ChromeExtensionBanner />
      </main>

      <Footer onOpenTopic={(topic) => setModalTopic(topic)} />

      <InfoModal topic={modalTopic} onClose={() => setModalTopic(null)} />

      <AuthBillingModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        initialPackId={preselectedPackId}
        user={authUser}
        authToken={authToken}
        creditsAvailable={creditsAvailable}
        envConfig={envConfig}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={({ user, token, creditsAvailable: nextCr }) => {
          setAuthToken(token);
          setAuthUser(user);
          setCreditsAvailable(nextCr);
        }}
        onLogout={() => {
          setAuthToken(null);
          setAuthUser(null);
          setRecentImages([]);
          setAuthModalOpen(false);
        }}
        onCreditsUpdated={(nextCr) => {
          setCreditsAvailable(nextCr);
          setAuthUser((prev) => (prev ? { ...prev, credits: nextCr } : null));
        }}
      />

      <DevToolsDrawer
        envConfig={envConfig}
        currentUser={authUser}
        authToken={authToken}
        seedAccounts={seedAccounts}
        onSwitchSeedAccount={handleSwitchSeedAccount}
        onCreditsGranted={(targetEmail, nextCredits) => {
          setSeedAccounts((prev) =>
            prev.map((acc) =>
              acc.email === targetEmail ? { ...acc, credits: nextCredits } : acc
            )
          );
          if (authUser?.email === targetEmail) {
            setCreditsAvailable(nextCredits);
            setAuthUser((prev) =>
              prev ? { ...prev, credits: nextCredits } : null
            );
          }
        }}
      />
    </div>
  );
}
