import { Platform } from "react-native";
export const helpFont =
	Platform.OS === "web"
		? '"Open Sans Condensed Light",sans-serif'
		: "OpenSans-CondensedLight";
