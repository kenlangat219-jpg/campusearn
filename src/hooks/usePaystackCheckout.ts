import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { db, ensureFreshVerifiedToken, handleFirestoreError, OperationType } from '../firebase';
import { parseJsonResponse, readApiJson } from '../lib/safeJson';
import { PACKAGE_PLANS, type PaidPackageType } from '../types';

interface PaystackPopupOptions {
  key: string;
  email: string;
  amount: number;
  currency: string;
  ref: string;
  channels: string[];
  metadata?: Record<string, unknown>;
  callback: (response: { reference: string }) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: PaystackPopupOptions) => { openIframe: () => void };
    };
  }
}

export interface PaystackStatus {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  channels: string[];
}

export type PaystackStep =
  | 'idle'
  | 'initializing'
  | 'waiting_mpesa'
  | 'verifying'
  | 'verified'
  | 'failed';

export function usePaystackCheckout() {
  const { firebaseUser } = useAuth();
  const [configStatus, setConfigStatus] = useState<PaystackStatus | null>(null);
  const [loadingPackage, setLoadingPackage] = useState<PaidPackageType | null>(null);
  const [step, setStep] = useState<PaystackStep>('idle');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/paystack/config')
      .then((res) => parseJsonResponse<Partial<PaystackStatus>>(res))
      .then(({ data }) => {
        setConfigStatus({
          configured: Boolean(data?.configured),
          mode: data?.mode || 'unconfigured',
          channels: data?.channels || ['mobile_money', 'card', 'bank'],
        });
      })
      .catch(() => {
        setConfigStatus({
          configured: false,
          mode: 'unconfigured',
          channels: ['mobile_money', 'card', 'bank'],
        });
      });
  }, []);

  async function verifyAndActivatePackage(reference: string, packageType: PaidPackageType) {
    if (!firebaseUser) return;
    setStep('verifying');
    await ensureFreshVerifiedToken(firebaseUser);
    const idToken = await firebaseUser.getIdToken();
    const verifyRes = await fetch('/api/paystack/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ reference, packageType }),
    });

    let verifyData: {
      verified?: boolean;
      reference?: string;
      channel?: string;
      amountKes?: number;
      error?: string;
    };
    try {
      verifyData = await readApiJson(
        verifyRes,
        'M-Pesa / Paystack verification failed. Retry.'
      );
    } catch (err) {
      setStep('failed');
      throw err;
    }

    if (!verifyData.verified) {
      setStep('failed');
      throw new Error(verifyData.error || 'M-Pesa / Paystack verification failed. Retry.');
    }

    const plan = PACKAGE_PLANS.find((p) => p.id === packageType)!;
    const paymentID = `pay_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`;
    const paymentRef = doc(db, 'payments', paymentID);
    const userRef = doc(db, 'users', firebaseUser.uid);
    const lbRef = doc(db, 'leaderboard', firebaseUser.uid);

    try {
      const batch = writeBatch(db);
      batch.set(paymentRef, {
        paymentID,
        userID: firebaseUser.uid,
        amount: plan.feeKes,
        packageType,
        paystackReference: verifyData.reference || reference,
        channel: verifyData.channel || 'mobile_money',
        status: 'success',
        date: serverTimestamp(),
      });
      batch.update(userRef, {
        packageType,
        packagePaidDate: new Date().toISOString(),
        lastPaymentId: paymentID,
        updatedAt: serverTimestamp(),
      });
      batch.update(lbRef, {
        packageType,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setStep('verified');
      setSuccessMessage(
        `${plan.name} package imewashwa (${verifyData.channel || 'M-Pesa'} · Ref ${verifyData.reference || reference}).`
      );
    } catch (err) {
      setStep('failed');
      handleFirestoreError(err, OperationType.WRITE, `payments/${paymentID}`);
    }
  }

  async function startCheckout(packageType: PaidPackageType, onRequireAuth: () => void) {
    setError(null);
    setSuccessMessage(null);

    if (!firebaseUser) {
      onRequireAuth();
      return;
    }
    if (!firebaseUser.emailVerified) {
      setError('Verify email yako kwanza kabla ya kununua package.');
      setStep('failed');
      return;
    }

    setLoadingPackage(packageType);
    setStep('initializing');
    try {
      await ensureFreshVerifiedToken(firebaseUser);
      const idToken = await firebaseUser.getIdToken();
      const initRes = await fetch('/api/paystack/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ packageType }),
      });

      const initData = await readApiJson<{
        publicKey?: string;
        reference?: string;
        amountSubunits?: number;
        authorization_url?: string;
        error?: string;
      }>(initRes, 'Failed to initialize Paystack transaction.');

      if (!initData.publicKey || !initData.reference || !initData.amountSubunits) {
        throw new Error(initData.error || 'Failed to initialize Paystack transaction.');
      }

      if (window.PaystackPop) {
        setStep('waiting_mpesa');
        const handler = window.PaystackPop.setup({
          key: initData.publicKey,
          email: firebaseUser.email || '',
          amount: initData.amountSubunits,
          currency: 'KES',
          ref: initData.reference,
          channels: ['mobile_money', 'card', 'bank'],
          metadata: {
            userID: firebaseUser.uid,
            packageType,
          },
          callback: (response) => {
            verifyAndActivatePackage(response.reference, packageType)
              .catch((err: unknown) => {
                setStep('failed');
                setError(err instanceof Error ? err.message : 'Payment verification failed.');
              })
              .finally(() => setLoadingPackage(null));
          },
          onClose: () => {
            setLoadingPackage(null);
            setStep('idle');
          },
        });
        handler.openIframe();
      } else if (initData.authorization_url) {
        setStep('waiting_mpesa');
        window.location.assign(initData.authorization_url);
      } else {
        throw new Error('Paystack Inline failed to load. Refresh and retry.');
      }
    } catch (err) {
      setStep('failed');
      setError(err instanceof Error ? err.message : 'Paystack initialization failed.');
      setLoadingPackage(null);
    }
  }

  function getStepLabel(pkgId: PaidPackageType, defaultLabel: string): string {
    if (loadingPackage !== pkgId && step !== 'verified') return defaultLabel;
    if (loadingPackage === pkgId) {
      if (step === 'initializing') return 'Initializing...';
      if (step === 'waiting_mpesa') return 'Waiting for M-Pesa...';
      if (step === 'verifying') return 'Verifying...';
    }
    if (step === 'verified' && loadingPackage === pkgId) return 'Verified';
    return defaultLabel;
  }

  return {
    configStatus,
    loadingPackage,
    step,
    error,
    successMessage,
    startCheckout,
    verifyAndActivatePackage,
    getStepLabel,
    clearMessages: () => {
      setError(null);
      setSuccessMessage(null);
      setStep('idle');
    },
  };
}
