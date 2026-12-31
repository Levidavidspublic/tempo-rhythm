import { createContext } from "react";

// Practice has its own device preference. The authenticated boundary
// supplies a separate namespace for each account on a shared browser.
export const SoundOwner = createContext("tempo.print.");
