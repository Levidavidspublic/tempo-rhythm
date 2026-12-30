import { useEffect, useState } from "react";
import { Text } from "react-native";
import { remaining } from "./daily";
import { useStyles, Words } from "./Paper";
export function Clock({ end }: { end: number }) {
	const s = useStyles();
	const [left, setLeft] = useState(() => remaining(end, Date.now()));
	useEffect(() => {
		const timer = setInterval(() => {
			const value = remaining(end, Date.now());
			setLeft(value);
			if (!value) clearInterval(timer);
		}, 500);
		return () => clearInterval(timer);
	}, [end]);
	return left ? (
		<Text accessibilityRole="timer" style={s.title}>
			{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
		</Text>
	) : (
		<Words>Time to rest. Save when you’re ready.</Words>
	);
}
