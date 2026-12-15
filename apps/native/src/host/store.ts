import AsyncStorage from "@react-native-async-storage/async-storage";
import type { KeyValueStore } from "@seatscout/client";

const releaseCache = async () => {
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (key) =>
      key.startsWith("seatscout.catalogue.") ||
      key.startsWith("seatscout.programme."),
  );
  if (!keys.length) return false;
  await AsyncStorage.multiRemove(keys);
  return true;
};

export const deviceStore: KeyValueStore = {
  read: async (key) => {
    try {
      const text = await AsyncStorage.getItem(key);
      return text === null ? undefined : JSON.parse(text);
    } catch {}
  },
  write: async (key, value) => {
    const text = JSON.stringify(value);
    try {
      await AsyncStorage.setItem(key, text);
    } catch {
      try {
        if (await releaseCache()) await AsyncStorage.setItem(key, text);
      } catch {}
    }
  },
};
