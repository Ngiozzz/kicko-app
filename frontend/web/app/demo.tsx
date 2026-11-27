import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@kicko/shared';
import { startDemo } from '../src/lib/demo';
import { KickoLoader } from '../src/components/KickoLoader';

// Entry point for the public owner demo ("See the owner dashboard" on the
// landing page): switches this tab into demo mode, then opens the real
// owner home on sample data. See src/lib/demo.ts.
export default function DemoEntry() {
  useEffect(() => {
    startDemo();
    router.replace('/owner');
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <KickoLoader inline />
    </View>
  );
}
