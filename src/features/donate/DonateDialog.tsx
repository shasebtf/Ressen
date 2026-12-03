import { openUrl } from "@tauri-apps/plugin-opener";
import { t } from "../../i18n";
import { Dialog } from "../../ui/Dialog";
import { toastError } from "../../ui/Toast";
import { MAINTAINER_DONATE_LINK, ORIGINAL_OWNER_DONATE_LINK } from "./links";

/** Two temporary donation destinations, each replaceable in links.ts. */
export function DonateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const openLink = (url: string) => {
    openUrl(url).catch(toastError);
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} title={t("donate.button")} width={520}>
      <div className="dlg-body flex flex-col gap-3">
        <p className="text-fg-2">
          You can donate to the original owner of this application via{" "}
          <DonationLink onClick={() => openLink(ORIGINAL_OWNER_DONATE_LINK)} />.
        </p>
        <p className="text-fg-2">
          You can also donate to the current maintainer of this application via{" "}
          <DonationLink onClick={() => openLink(MAINTAINER_DONATE_LINK)} />.
        </p>
      </div>
    </Dialog>
  );
}

function DonationLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="text-accent underline underline-offset-2" onClick={onClick}>
      Discord
    </button>
  );
}
