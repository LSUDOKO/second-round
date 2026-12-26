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

/** Offers a message on Telegram when money is waiting for an address. */
export function Alerts({ address }: { address: string }) {
  const [name, setName] = useState<string>();
  useEffect(() => {
    bot().then(setName);
  }, []);
  if (!name) return null;
  return (
    <div>
      <p>
        <a className="button second" href={`https://t.me/${name}?start=${address}`}>
          Tell me on Telegram when money waits
        </a>
      </p>
      <p className="hint">
        This opens our bot and sends it this address. We keep the address and your chat's number
        until you send /stop. Telegram sees both.
      </p>
    </div>
  );
}
