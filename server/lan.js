import { networkInterfaces } from "node:os";

export function lanAddress(requested) {
  const addresses = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries || [])
      .filter((entry) => entry.family === "IPv4" && !entry.internal)
      .map(({ address }) => ({ name, address })),
  );
  if (requested && addresses.some(({ address }) => address === requested))
    return requested;
  const wireless = addresses.filter(({ name }) => /wi-?fi|wireless|^wl/i.test(name));
  const candidates = wireless.length ? wireless : addresses;
  if (!requested && candidates.length === 1) return candidates[0].address;
  const available = addresses.map(({ name, address }) => `${name}: ${address}`).join(", ");
  throw new Error(available
    ? `Select the host's Wi-Fi IPv4 address using npm run dev:lan -- <address>. Available: ${available}`
    : "Connect the host to the network and start again. No LAN IPv4 address was found.");
}
