import { Redirect, Stack } from 'expo-router';
import { useFlow } from '@/components/flow/App';
import { Loading } from '@/components/flow/UI';
import { motion as duration } from '@/lib/flow/zen';
export default function TempoLayout() {
  const { gate, c, motion } = useFlow();
  if (gate === 'loading') return <Loading />;
  if (gate !== 'ready')
    return (
      <Redirect href={gate === 'onboarding' ? '/onboarding' : '/sign-in'} />
    );
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: c.ground },
        animation: motion ? 'none' : 'fade',
        animationDuration: duration.base,
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="calendar" />
      <Stack.Screen name="habits" />
      <Stack.Screen name="journal" />
      <Stack.Screen name="routines" />
      <Stack.Screen name="movement" />
      <Stack.Screen name="breathwork" />
      <Stack.Screen name="session-player" />
      <Stack.Screen name="tracking" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="accessibility" />
      <Stack.Screen name="templates" />
      <Stack.Screen name="page/[id]" />
      <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
      <Stack.Screen
        name="voice-call"
        options={{ presentation: 'fullScreenModal' }}
      />
    </Stack>
  );
}
