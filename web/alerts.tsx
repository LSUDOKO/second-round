import { useEffect, useState } from "react";

/** The bot's name does not change, so one page asks once. A copy of the site without one shows nothing. */
let asked: Promise<string | undefined> | undefined;
const bot = () => {
  asked ??= fetch("/api/alerts")
    .then(async (response): Promise<{ bot?: string }> => (response.ok ? response.json() : {}))
    .then(({ bot }) => (/^\w+$/.test(bot ?? "") ? bot : undefined))
    .catch(() => undefined);
  return asked;
};

/** Offers a message on Telegram when money is waiting for an address, or when someone objects to its table. */
export function Alerts({
  address,
  label = "Tell me on Telegram when money waits",
}: {
  address: string;
  label?: string;
}) {
  const [name, setName] = useState<string>();
  useEffect(() => {
    bot().then(setName);
  }, []);
  if (!name) return null;
  return (
    <div>
      <p>
        <a className="button second" href={`https://t.me/${name}?start=${address}`}>
          {label}
        </a>
      </p>
      <p className="hint">
        This opens our bot and sends it this address. We keep the address and your chat's number
        until you send /stop. Telegram sees both.
      </p>
    </div>
  );
}
