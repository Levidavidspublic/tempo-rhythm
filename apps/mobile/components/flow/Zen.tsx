// Native renderings of logo-a.svg, mascot-steady.svg and the three static
// planes from the Zen phone sign-in artwork. No asset or network lookups.

import { Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import {
  type as font,
  frame,
  paper,
  radius,
  size,
  space,
} from '@/lib/flow/zen';
import { useFlow } from './App';

export function Mark({ size = frame.logo }: { size?: number }) {
  return (
    <Svg accessible={false} width={size} height={size} viewBox="0 0 32 32">
      <Rect width="32" height="32" rx="7" fill={paper.seal}></Rect>
      <Path d="M11.6 6.5h8.8l4.6 19.2H7z" fill={paper.ground}></Path>
      <Rect
        x="5.8"
        y="25"
        width="20.4"
        height="2.6"
        rx="1.2"
        fill={paper.ground}
      ></Rect>
      <Path
        d="M11.1 9.4h9.8v3.3h-3.3v9.2h-3.2v-9.2h-3.3z"
        fill={paper.seal}
      ></Path>
      <Circle cx="16" cy="22.4" r="1.9" fill={paper.seal}></Circle>
    </Svg>
  );
}
export function Mascot() {
  return (
    <Svg accessible={false} width={40} height={48} viewBox="0 0 200 240">
      <G transform="rotate(0 100 222)">
        <Rect
          x="52"
          y="200"
          width="96"
          height="22"
          rx="6"
          fill={paper.woodDark}
          stroke={paper.ink}
          strokeWidth="3"
        />
        <Path
          d="M62 200 L138 200 L114 38 L86 38 Z"
          fill={paper.wood}
          stroke={paper.ink}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <Rect
          x="88"
          y="30"
          width="24"
          height="10"
          rx="3"
          fill={paper.woodDark}
          stroke={paper.ink}
          strokeWidth="3"
        />
        <Path
          d="M90 60 L110 60 L118 150 L82 150 Z"
          fill={paper.ground}
          stroke={paper.ink}
          strokeWidth="2"
          strokeLinejoin="round"
          opacity=".9"
        />
        <G stroke={paper.ink} strokeWidth="1.5" opacity=".45">
          <Path d="M92 75h4" />
          <Path d="M93 90h4" />
          <Path d="M94 105h4" />
          <Path d="M95 120h4" />
          <Path d="M96 135h4" />
          <Path d="M104 75h4" />
          <Path d="M103 90h4" />
          <Path d="M102 105h4" />
          <Path d="M101 120h4" />
          <Path d="M100 135h4" />
        </G>
        <Ellipse cx="78" cy="186" rx="6" ry="3.5" fill={paper.sakuraWash} />
        <Ellipse cx="122" cy="186" rx="6" ry="3.5" fill={paper.sakuraWash} />
        <Circle cx="88" cy="178" r="4.5" fill={paper.ink} />
        <Circle cx="112" cy="178" r="4.5" fill={paper.ink} />
        <Path
          d="M92 188 Q100 195 108 188"
          fill="none"
          stroke={paper.ink}
          strokeWidth="3"
          strokeLinecap="round"
        />

        <G transform="rotate(0 100 158)">
          <Line
            x1="100"
            y1="158"
            x2="100"
            y2="52"
            stroke={paper.ink}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <Rect
            x="91"
            y="84"
            width="18"
            height="14"
            rx="3"
            fill={paper.accent}
            stroke={paper.ink}
            strokeWidth="2.5"
          />
        </G>
        <Circle
          cx="100"
          cy="158"
          r="5"
          fill={paper.seal}
          stroke={paper.ink}
          strokeWidth="2"
        />
      </G>
    </Svg>
  );
}
export function Wash({ strong = false }: { strong?: boolean }) {
  const { c } = useFlow();
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={{
        position: 'absolute',
        bottom: 0,
        width: '100%',
        height: strong ? 190 : 140,
        opacity: strong ? 1 : 0.52,
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 1440 260"
        preserveAspectRatio="none"
      >
        <Path
          fill={c.waveWash}
          opacity=".18"
          d="M0 260 L0 150 C120 110 200 70 300 95 C390 118 450 60 560 70 C680 80 720 140 840 120 C960 100 1020 40 1140 60 C1260 80 1340 130 1440 110 L1440 260 Z"
        />
        <Path
          fill={c.accent}
          opacity=".22"
          d="M0 260 L0 190 C140 160 230 120 340 150 C460 182 520 120 640 130 C760 140 820 190 960 175 C1080 162 1160 120 1280 140 C1360 152 1400 170 1440 165 L1440 260 Z"
        />
        <Path
          fill={c.accent}
          opacity=".34"
          d="M0 260 L0 230 C160 215 260 190 400 205 C560 222 640 200 780 210 C920 220 1040 198 1180 212 C1300 224 1380 215 1440 220 L1440 260 Z"
        />
      </Svg>
    </View>
  );
}
export function Tag({
  label,
  pink = false,
  done = false,
}: {
  label: string;
  pink?: boolean;
  done?: boolean;
}) {
  const { c, device } = useFlow();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: pink ? c.sakuraChip : done ? c.doneWash : c.sunken,
        borderRadius: radius.pill,
        paddingHorizontal: space[2],
        paddingVertical: space[1],
        maxWidth: '100%',
      }}
    >
      <Text
        style={{
          color: pink ? c.onSakuraChip : done ? c.done : c.inkMuted,
          fontSize: device.largeText ? size.sm : size.xs,
          fontFamily: font.sans,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
export function Progress({ value }: { value: number }) {
  const { c } = useFlow();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}
      style={{
        height: space[2],
        borderRadius: radius.pill,
        backgroundColor: c.sunken,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          backgroundColor: c.accent,
          borderRadius: radius.pill,
          height: '100%',
        }}
      />
    </View>
  );
}
