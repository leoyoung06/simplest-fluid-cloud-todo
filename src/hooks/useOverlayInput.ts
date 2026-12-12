import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent } from "react";
import { invoke } from "@tauri-apps/api/core";

export function useOverlayInput() {
  const [isInputLocked, setIsInputLocked] = useState(false);
  const locked = useRef(false);
  const group = useRef<HTMLFormElement | null>(null);
  const pendingInput = useRef<HTMLInputElement | null>(null);

  const lockInput = useCallback(() => {
    locked.current = true;
    setIsInputLocked(true);
  }, []);

  const releaseInput = useCallback(() => {
    if (!locked.current) return;
    locked.current = false;
    pendingInput.current = null;
    const active = document.activeElement;
    const form = group.current;
    group.current = null;
    setIsInputLocked(false);
    if (active instanceof HTMLElement && form?.contains(active)) active.blur();
    invoke("set_input_focusable", { focusable: false }).catch(() => { });
  }, []);

  useEffect(() => {
    window.addEventListener("blur", releaseInput);
    return () => window.removeEventListener("blur", releaseInput);
  }, [releaseInput]);

  const activateInput = (event: MouseEvent<HTMLFormElement>, fallback?: HTMLInputElement | null) => {
    if (event.button !== 0) return;
    const target = event.target;
    const field = target instanceof Element ? target.closest("label")?.control : null;
    const clickedInput = target instanceof HTMLInputElement ? target : field instanceof HTMLInputElement ? field : null;
    const input = clickedInput ?? fallback;
    if (target instanceof Element && target.closest("select,button")) {
      if (target.closest("select")) {
        lockInput();
        void invoke("set_input_focusable", { focusable: true }).catch(() => { });
      }
      return;
    }
    if (!input || input.disabled) {
      // Quick dates and other buttons should keep the current field focused.
      if (target instanceof Element && target.closest("button")) event.preventDefault();
      return;
    }

    if (input.type === "date" || input.type === "time" || input.type === "color" || input.type === "file" || input.type === "range" || input.type === "checkbox") { lockInput(); void invoke("set_input_focusable", { focusable: true }).catch(() => { }); return; }
    if (locked.current && document.hasFocus()) {
      pendingInput.current = null;
      if (!clickedInput) {
        event.preventDefault();
        input.focus({ preventScroll: true });
      }
      return;
    }

    event.preventDefault();
    group.current = event.currentTarget;
    pendingInput.current = input;
    lockInput();
    void invoke("set_input_focusable", { focusable: true }).catch(() => { }).then(() => {
      requestAnimationFrame(() => {
        if (pendingInput.current !== input || !input.isConnected) return;
        pendingInput.current = null;
        input.focus({ preventScroll: true });
      });
    });
  };

  return {
    isInputLocked,
    acquire: async () => {
      lockInput();
      await invoke("set_input_focusable", { focusable: true }).catch(() => { });
    },
    lockInput,
    releaseInput,
    activateInput,
    inputEvents: {
      onFocus: (event: FocusEvent<HTMLFormElement>) => {
        group.current = event.currentTarget;
        lockInput();
      },
      onBlur: (event: FocusEvent<HTMLFormElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) releaseInput();
      },
      onKeyDown: (event: KeyboardEvent<HTMLFormElement>) => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
          if (event.key === "Enter") event.preventDefault();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          releaseInput();
        }
      },
    },
  };
}
