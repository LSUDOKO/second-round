import { useState } from "react";
import tablet from "../art/tablet.webp";
import { Intro, mount } from "../ui";
import { Begin } from "./begin";
import { Running } from "./running";
import { useWork } from "./work";

function Start() {
  const [contract, setContract] = useState(
    () => new URLSearchParams(location.search).get("contract")?.trim() ?? "",
  );
  const [text, setText] = useState<string>();
  const work = useWork();
  const created = (id: string, table: string) => {
    history.replaceState(null, "", `?contract=${id}`);
    setText(table);
    setContract(id);
  };
  return contract ? (
    <Running work={work} contract={contract} given={text} />
  ) : (
    <Begin work={work} created={created} />
  );
}

mount(
  "/start/",
  <>
    <Intro title="Start a repayment" art={tablet}>
      <p>
        For whoever leads a recovery. Publish who is owed what, give people time to object, and
        deposit money as it comes back. Everything here is on testnet, so use test money only.
      </p>
    </Intro>
    <Start />
  </>,
);
