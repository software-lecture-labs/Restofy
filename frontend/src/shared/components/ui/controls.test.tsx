import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useToast } from "@/shared/hooks/use-toast";
import { ActionMenu } from "./action-menu";
import { ConfirmDialog } from "./confirm-dialog";
import { Dialog } from "./dialog";
import { IconButton } from "./icon-button";
import { InputField } from "./input-field";
import { Popover } from "./popover";
import { Switch } from "./switch";
import { Toast } from "./toast";

const icon = ["M4 4h16"];

afterEach(() => vi.useRealTimers());

describe("IconButton", () => {
  it("says what it does and for what", () => {
    render(<IconButton icon={icon} label="Masa 4: Düzenle" title="Düzenle" />);
    const button = screen.getByRole("button", { name: "Masa 4: Düzenle" });
    expect(button).toHaveAttribute("title", "Düzenle");
    expect(button).toHaveAttribute("type", "button");
  });

  it("turns its icon while it works and cannot be used twice meanwhile", () => {
    const onClick = vi.fn();
    const { container, rerender } = render(<IconButton icon={icon} label="Yenile" busy onClick={onClick} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
    expect(container.querySelector("svg")).toHaveClass("motion-safe:animate-spin");

    rerender(<IconButton icon={icon} label="Yenile" onClick={onClick} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("Switch", () => {
  it("asks for the other state", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch aria-label="Animasyonlar" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Animasyonlar", checked: false }));
    rerender(<Switch aria-label="Animasyonlar" checked onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch", { checked: true }));
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it("can be unavailable", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="Masa" checked disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ActionMenu", () => {
  const edit = vi.fn();
  const menu = () =>
    render(
      <>
        <ActionMenu
          label="Masa 4: Diğer işlemler"
          title="Diğer işlemler"
          items={[
            { key: "edit", label: "Düzenle", icon, onSelect: edit },
            { key: "off", label: "Kullanıma kapat", icon, onSelect: vi.fn(), unavailable: "Açık oturum var" },
            { key: "delete", label: "Masayı sil", icon, onSelect: vi.fn(), danger: true },
          ]}
        />
        <button type="button">başka</button>
      </>,
    );
  const button = () => screen.getByRole("button", { name: "Masa 4: Diğer işlemler" });

  it("shows its actions on demand and closes after one was chosen", () => {
    menu();
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();
    fireEvent.click(button());
    expect(button()).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Düzenle" }));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it("says why an action is not available", () => {
    menu();
    fireEvent.click(button());
    const item = screen.getByRole("button", { name: /Kullanıma kapat/ });
    expect(item).toBeDisabled();
    expect(item).toHaveTextContent("Açık oturum var");
  });

  it("marks an action that cannot be taken back", () => {
    menu();
    fireEvent.click(button());
    expect(screen.getByRole("button", { name: "Masayı sil" })).toHaveClass("enabled:text-danger");
    expect(screen.getByRole("button", { name: "Düzenle" })).not.toHaveClass("enabled:text-danger");
  });

  it("closes with Escape and returns to its button", () => {
    menu();
    fireEvent.click(button());
    fireEvent.keyDown(document, { key: "a" });
    expect(screen.getByText("Düzenle")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it("closes when the person turns to something else", () => {
    menu();
    fireEvent.click(button());
    fireEvent.pointerDown(screen.getByText("Düzenle"));
    expect(screen.getByText("Düzenle")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText("başka"));
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();

    fireEvent.click(button());
    fireEvent.focusIn(screen.getByText("başka"));
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();
  });

  it("closes with its own button", () => {
    menu();
    fireEvent.click(button());
    fireEvent.click(button());
    expect(screen.queryByText("Düzenle")).not.toBeInTheDocument();
  });
});

describe("Popover", () => {
  it("opens, stays open while it is used and closes with Escape", () => {
    render(
      <Popover label="Görünüm ayarları" icon={icon}>
        <button type="button">ayar</button>
      </Popover>,
    );
    const button = screen.getByRole("button", { name: "Görünüm ayarları" });
    fireEvent.click(button);
    fireEvent.click(screen.getByText("ayar"));
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("ayar")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

describe("Dialog", () => {
  it("opens over the page under its title", () => {
    render(
      <Dialog title="Masayı düzenle" onClose={vi.fn()}>
        içerik
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: "Masayı düzenle" })).toHaveAttribute("open");
  });

  it("closes with Escape and on a click next to it, not inside", () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Masayı düzenle" onClose={onClose}>
        <p>içerik</p>
      </Dialog>,
    );
    fireEvent.pointerDown(screen.getByText("içerik"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(1);
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(screen.getByRole("dialog"), cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("stays open while it works", () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Masayı düzenle" busy onClose={onClose}>
        içerik
      </Dialog>,
    );
    fireEvent.pointerDown(screen.getByRole("dialog"));
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("ConfirmDialog", () => {
  it("stays open until the confirmed action is over, then closes", async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        title="Masa 4 silinsin mi?"
        text="Geçmiş kayıtlar korunur."
        confirmLabel="Masayı sil"
        cancelLabel="Vazgeç"
        look="danger"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );
    const confirm = screen.getByRole("button", { name: "Masayı sil" });
    expect(confirm).toHaveClass("bg-danger");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("confirms with the main look unless told otherwise", () => {
    render(
      <ConfirmDialog title="?" text="" confirmLabel="Evet" cancelLabel="Hayır" onConfirm={vi.fn()} onClose={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Evet" })).toHaveClass("bg-brand");
  });
});

describe("InputField", () => {
  it("is found by its label and explains what is wrong", () => {
    const { rerender } = render(<InputField label="Masa no" defaultValue="4" />);
    expect(screen.getByLabelText("Masa no")).toBeValid();
    rerender(<InputField label="Masa no" error="Masa no yaz." />);
    expect(screen.getByLabelText("Masa no")).toBeInvalid();
    expect(screen.getByLabelText("Masa no")).toHaveAccessibleDescription("Masa no yaz.");
  });
});

describe("Toast", () => {
  function Screen() {
    const [message, show] = useToast();
    return (
      <>
        <button type="button" onClick={() => show("Masa kaydedildi")}>
          kaydet
        </button>
        <button type="button" onClick={() => show("Olmadı", "problem")}>
          boz
        </button>
        <Toast message={message} />
      </>
    );
  }
  const wait = (time: number) => act(() => void vi.advanceTimersByTime(time));

  it("is announced and goes away by itself", () => {
    vi.useFakeTimers();
    render(<Screen />);
    fireEvent.click(screen.getByText("kaydet"));
    expect(screen.getByText("Masa kaydedildi").parentElement).toHaveAttribute("aria-live", "polite");
    wait(2500);
    expect(screen.getByText("Masa kaydedildi")).toBeInTheDocument();
    wait(200);
    expect(screen.queryByText("Masa kaydedildi")).not.toBeInTheDocument();
  });

  it("starts anew with the next message", () => {
    vi.useFakeTimers();
    render(<Screen />);
    fireEvent.click(screen.getByText("kaydet"));
    wait(2000);
    fireEvent.click(screen.getByText("kaydet"));
    wait(2000);
    expect(screen.getByText("Masa kaydedildi")).toBeInTheDocument();
  });

  it("leaves time to read a problem and announces it at once", () => {
    vi.useFakeTimers();
    render(<Screen />);
    fireEvent.click(screen.getByText("boz"));
    expect(screen.getByRole("alert")).toHaveTextContent("Olmadı");
    wait(6000);
    expect(screen.getByText("Olmadı")).toBeInTheDocument();
    wait(2000);
    expect(screen.queryByText("Olmadı")).not.toBeInTheDocument();
  });
});
