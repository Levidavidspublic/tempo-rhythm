import { type Href, router } from 'expo-router';
import {
  Ellipsis,
  File,
  List,
  MessageCircle,
  PanelTop,
} from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type as font, frame, size, space } from '@/lib/flow/zen';
import { translate } from '@/lib/v3/i18n';
import { useFlow } from './App';
import { Press } from './Press';

const tabs = [
  ['today', PanelTop],
  ['tasks', List],
  ['coach', MessageCircle],
  ['notes', File],
  ['more', Ellipsis],
] as const;
export function ZenTabs({
  current,
  navigate,
}: {
  current: string;
  navigate?: (key: string) => void;
}) {
  const { lang, c, device } = useFlow();
  const [focus, set] = useState('');
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: c.glass,
        borderTopWidth: 1,
        borderColor: c.line,
        paddingBottom: bottom,
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: frame.width,
          direction: lang === 'he' ? 'rtl' : 'ltr',
          flexDirection: 'row',
          gap: space[2],
          minHeight: frame.tabs - 1,
          paddingHorizontal: space[2],
        }}
      >
        {tabs.map(([key, Icon]) => {
          const on = key === current;
          const label = translate(lang, 'today', `tab.${key}`);
          const color = on ? c.accent : c.inkMuted;
          return (
            <Press
              key={key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              aria-selected={on}
              onFocus={() => set(key)}
              onBlur={() => set('')}
              onPress={() => {
                if (key === 'more') {
                  if (current !== 'more' || !navigate)
                    router.navigate('/explore');
                  return;
                }
                if (navigate) navigate(key);
                else router.navigate(('/' + key) as Href);
              }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: frame.bar,
                gap: space[1],
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? c.hover : 'transparent',
                outlineWidth: focus === key ? frame.focus : 0,
                outlineColor: c.accent,
                outlineOffset: -frame.offset,
              })}
            >
              <Icon size={size.lg} strokeWidth={on ? 2.1 : 1.6} color={color} />
              <Text
                style={{
                  textAlign: 'center',
                  fontFamily: font.sans,
                  color,
                  fontWeight: on ? '700' : '400',
                  fontSize: device.largeText ? size.sm : size.xs,
                }}
              >
                {label}
              </Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
