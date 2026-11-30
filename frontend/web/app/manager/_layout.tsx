import { useEffect } from 'react';
import { View } from 'react-native';
import { Slot } from 'expo-router';
import { colors } from '@kicko/shared';
import { useRoleGate } from '../../src/lib/useRoleGate';
import { ManagerShell } from '../../src/components/manager/ManagerShell';
import { KickoLoader } from '../../src/components/KickoLoader';
import { registerServiceWorker, syncPush } from '../../src/lib/push';

// Auth/role gate for every /manager/* screen — see useRoleGate for the
// shared checks (auth, role, session-inactivity timeout). Managers never
// self-register (see owner/managers.tsx), so an unauthenticated visitor
// bounces to the manager sign-in page specifically, not the generic one.
export default function ManagerLayout() {
  const { status, name, avatarUrl } = useRoleGate('manager');

  // Push: keep this device's subscription tied to whoever is signed in.
  useEffect(() => {
    if (status !== 'ready') return;
    registerServiceWorker();
    syncPush();
  }, [status]);

  if (status === 'checking') {
    return (
      <View style={styles.center}>
        <KickoLoader />
      </View>
    );
  }

  return (
    <ManagerShell userName={name} avatarUrl={avatarUrl}>
      <Slot />
    </ManagerShell>
  );
}

const styles = {
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.bg },
};
