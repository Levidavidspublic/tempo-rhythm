import { Tabs } from 'expo-router';
import {
  Ellipsis,
  FileText,
  ListChecks,
  MessageCircle,
  Sun,
} from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFlow } from '@/components/flow/App';
import { go } from '@/components/flow/UI';
import { translate } from '@/lib/v3/i18n';

const tabs = [
  ['today', Sun],
  ['tasks', ListChecks],
  ['coach', MessageCircle],
  ['notes', FileText],
  ['more', Ellipsis],
] as const;
export default function TabsLayout() {
  const { lang, c, device } = useFlow();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      initialRouteName="today"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.ground },
      }}
      tabBar={({ navigation, state }) => (
        <View
          style={{
            paddingHorizontal: 10,
            paddingBottom: Math.max(8, bottom),
            backgroundColor: c.ground,
          }}
        >
          <View
            accessibilityRole="tablist"
            style={{
              direction: lang === 'he' ? 'rtl' : 'ltr',
              flexDirection: 'row',
              backgroundColor: c.paper,
              borderColor: c.line,
              borderWidth: 1,
              borderRadius: 23,
              padding: 5,
            }}
          >
            {tabs.map(([key, Icon]) => {
              const on = key === state.routes[state.index]?.name;
              const label = translate(lang, 'today', `tab.${key}`);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: on }}
                  onPress={() =>
                    key === 'more' ? go('/explore') : navigation.navigate(key)
                  }
                  style={{
                    gap: 3,
                    alignItems: 'center',
                    flex: 1,
                    paddingVertical: 9,
                    backgroundColor: on ? c.accentWash : c.paper,
                    borderRadius: 18,
                  }}
                >
                  <Icon size={21} color={on ? c.accent : c.inkMuted} />
                  <Text
                    style={{
                      fontSize: device.largeText ? 15 : 13,
                      color: on ? c.accent : c.inkMuted,
                      fontWeight: '600',
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    >
      {tabs.slice(0, 4).map(([name]) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
