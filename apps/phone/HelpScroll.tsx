import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Platform, ScrollView, type TextProps } from "react-native";
import { FixedHelp, type safetyFor } from "./Safety";

export const air = 8;
type Box = { y: number; height: number };
export type Anchor = {
	text: TextProps["onTextLayout"];
	group: (y: number) => void;
	panel: (box: Box) => void;
};
type Help = NonNullable<ReturnType<typeof safetyFor>>;

// Prefer the complete panel paragraph. In a dose answer the number can be
// several wrapped lines into the first paragraph, so use its actual line.
function browserAnchor(view: HTMLElement, urgent: boolean) {
	const node = urgent
		? view.querySelector(".urgent p,[role=alert] [role=link]")
		: view.querySelector("a,[role=link]");
	const target =
		urgent && node?.getAttribute("role") === "link" ? node.parentElement : node;
	if (!target) return;
	const box = target.getBoundingClientRect();
	return {
		y: box.top - view.getBoundingClientRect().top + view.scrollTop,
		height: box.height,
	};
}

export function HelpScroll({
	help,
	room,
	indicate,
}: {
	help: Help;
	room: number;
	indicate: (value: string) => void;
}) {
	const ref = useRef<ScrollView>(null);
	const [viewport, setViewport] = useState(0);
	const [content, setContent] = useState(0);
	const [group, setGroup] = useState(0);
	const [panel, setPanel] = useState<Box>();
	const [text, setText] = useState<Box>();
	const [compactHeight, setCompactHeight] = useState(0);
	const [width, setWidth] = useState(0);
	const [tooTall, setTooTall] = useState(0);
	const large =
		!!help.urgent &&
		compactHeight > 0 &&
		room - 48 >= Math.max(compactHeight + 22, tooTall) + air;
	const previous = useRef("");
	const anchor: Anchor = {
		group: setGroup,
		panel: setPanel,
		text: ({ nativeEvent: { lines } }) => {
			const line = lines.find((row) => row.text.includes("101"));
			if (line) setText({ y: line.y + 2, height: line.height });
		},
	};
	const arrows = useCallback(
		(offset: number, total: number, height: number) => {
			const above = offset > 1,
				below = offset + height < total - 1;
			indicate(above ? (below ? "↕" : "↑") : below ? "↓" : "");
		},
		[indicate],
	);
	useLayoutEffect(() => {
		const scroll = ref.current;
		if (!scroll || !content || !viewport) return;
		const web =
			Platform.OS === "web" ? (scroll as unknown as HTMLElement) : null;
		const align = () => {
			const height = web?.clientHeight ?? viewport;
			const total = web?.scrollHeight ?? content;
			const box = web
				? browserAnchor(web, help.urgent)
				: help.urgent
					? panel && { y: group + panel.y, height: panel.height }
					: text;
			if (!box && total > height) return;
			const key = [
				width,
				height,
				total,
				help.line,
				help.urgent,
				box?.y.toFixed(1),
				box?.height,
			].join("/");
			if (previous.current === key) return;
			previous.current = key;
			let offset = 0;
			if (box && total > height && box.y + box.height + air > height) {
				offset = Math.min(
					total - height,
					Math.max(0, Math.ceil(box.y - (height - box.height) / 2)),
				);
			}
			if (web) web.scrollTop = offset;
			else scroll.scrollTo({ y: offset, animated: false });
			arrows(offset, total, height);
		};
		align();
		if (!web) return;
		// A resize and a font change can occur in the same frame. Watch both
		// boxes, including when their final sizes match a previous React render.
		web.style.overflowAnchor = "none";
		const observer = new ResizeObserver(align);
		observer.observe(web);
		if (web.firstElementChild) observer.observe(web.firstElementChild);
		return () => observer.disconnect();
	}, [
		content,
		viewport,
		width,
		group,
		panel,
		text,
		help.line,
		help.urgent,
		arrows,
	]);
	return (
		<ScrollView
			testID="help-scroll"
			ref={ref}
			onLayout={({ nativeEvent: { layout } }) => {
				setViewport(layout.height);
				setWidth(layout.width);
			}}
			onContentSizeChange={(_, height) => {
				setContent(height);
				if (!large) setCompactHeight(height);
				else if (height + air > room - 48) setTooTall(height);
			}}
			onScroll={({ nativeEvent: e }) =>
				arrows(
					e.contentOffset.y,
					e.contentSize.height,
					e.layoutMeasurement.height,
				)
			}
			scrollEventThrottle={16}
			style={{ flexGrow: 0, flexShrink: 1 }}
			contentContainerStyle={{
				maxWidth: 640,
				width: "100%",
				alignSelf: "center",
			}}
			keyboardShouldPersistTaps="handled"
		>
			<FixedHelp help={help} anchor={anchor} roomForLinks={large} />
		</ScrollView>
	);
}
