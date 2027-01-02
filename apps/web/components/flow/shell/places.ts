import { betaScreens, isAuth, routes, screens } from "../routes";

export function places(mock: boolean, admin: boolean) {
  return screens.filter((key) => {
    if (key === "approvals") return admin;
    return (
      !isAuth(key) &&
      key !== "onboarding" &&
      !routes[key].path.includes(":") &&
      (mock || betaScreens.has(key))
    );
  });
}
