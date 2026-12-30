import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
	Dimensions,
	Keyboard,
	Platform,
	useWindowDimensions,
	type KeyboardEvent,
	type View,
} from "react-native";

// The outer view is inside SafeAreaView. Intersect its measured bounds with
// the keyboard frame in window coordinates. A resized window already ends
// at the keyboard and must not lose the keyboard height a second time.
export function availableRoom(
	top: number,
	height: number,
	keyboardTop: number,
) {
	return Math.max(0, Math.min(height, keyboardTop - top));
}
export function useRoom(safeTop = 0) {
	const frame = useRef<View>(null);
	const windowSize = useWindowDimensions();
	const [bounds, setBounds] = useState<{
		y: number;
		height: number;
		width: number;
	}>();
	const [keyboard, setKeyboard] = useState(
		() => Keyboard.metrics?.()?.screenY ?? Infinity,
	);
	const [eventScale, setEventScale] = useState(1);
	const [visual, setVisual] = useState<{ top: number; height: number }>();
	const measure = useCallback(() => {
		const node = frame.current;
		if (!node) return;
		const record = (y: number, height: number, width: number) => {
			if (height && width)
				setBounds((old) =>
					old?.y === y && old.height === height && old.width === width
						? old
						: { y, height, width },
				);
		};
		if (Platform.OS === "web") {
			const rect = (node as unknown as HTMLElement).getBoundingClientRect();
			record(rect.top, rect.height, rect.width);
		} else
			node.measureInWindow((_x, y, width, height) => record(y, height, width));
	}, []);
	useLayoutEffect(() => {
		const show = (event: KeyboardEvent) => {
			measure();
			const { height, screenY } = event.endCoordinates;
			setEventScale(Dimensions.get("window").fontScale);
			setKeyboard(
				screenY > 0 ? screenY : Dimensions.get("screen").height - height,
			);
		};
		const hide = () => setKeyboard(Infinity);
		const listeners = [
			Keyboard.addListener("keyboardDidShow", show),
			Keyboard.addListener("keyboardDidHide", hide),
		];
		if (Platform.OS === "ios")
			listeners.push(
				Keyboard.addListener("keyboardWillChangeFrame", show),
				Keyboard.addListener("keyboardWillHide", hide),
			);
		const viewport = Platform.OS === "web" ? window.visualViewport : null;
		const update = () => {
			measure();
			if (viewport)
				setVisual(
					viewport.scale === 1 && viewport.height < window.innerHeight
						? { top: viewport.offsetTop, height: viewport.height }
						: undefined,
				);
		};
		update();
		viewport?.addEventListener("resize", update);
		viewport?.addEventListener("scroll", update);
		return () => {
			for (const item of listeners) item.remove();
			viewport?.removeEventListener("resize", update);
			viewport?.removeEventListener("scroll", update);
		};
	}, [measure]);
	// Android can measure relative to the visible window, excluding the status bar.
	const y = Math.max(safeTop, bounds?.y ?? 0);
	const top = Math.max(0, (visual?.top ?? 0) - y);
	const bottom = Math.min(
		keyboard,
		visual ? visual.top + visual.height : Infinity,
	);
	const height = availableRoom(
		y + top,
		(bounds?.height ?? windowSize.height) - top,
		bottom,
	);
	const width = bounds?.width ?? windowSize.width;
	const scale = Math.max(eventScale, windowSize.fontScale || 1);
	// Expand the inline links only with space for their two taller lines.
	const roomForLinks = !!bounds && height >= (width < 360 ? 380 : 340) * scale;
	return {
		frame,
		measure,
		roomForLinks,
		height,
		narrow: scale > 1 && height < 360,
		style: { top, maxHeight: Number.isFinite(bottom) ? height : undefined },
	};
}
