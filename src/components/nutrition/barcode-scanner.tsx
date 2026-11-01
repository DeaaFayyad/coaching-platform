"use client";

import { Loader2Icon, ScanBarcodeIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lookupBarcode } from "@/lib/actions/diary";
import type { FoodItem } from "@/lib/nutrition/providers/types";

// The Barcode Detection API isn't in TypeScript's DOM types yet.
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

type CameraState = "idle" | "starting" | "scanning" | "denied" | "unavailable" | "no-detector";

const TBC_NOTE = "Barcode lookup: TBC. No barcode database is configured yet, so only barcodes saved on your coach's own foods are found.";

/**
 * Barcode entry point (behind NEXT_PUBLIC_FEATURE_BARCODE). Camera permission is requested only when the user
 * taps "Start camera"; the stream is stopped as soon as a code is read or the dialog closes. Typing the number
 * always works, which also covers browsers without the Barcode Detection API (e.g. iOS Safari).
 */
export function BarcodeScanner({ onFound }: { onFound: (item: FoodItem) => void }) {
  const [open, setOpen] = useState(false);
  const [camera, setCamera] = useState<CameraState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [pending, startLookup] = useTransition();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function stopCamera() {
    if (loopRef.current) clearInterval(loopRef.current);
    loopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  // Never leave the camera running if the component goes away.
  useEffect(() => stopCamera, []);

  function lookup(code: string) {
    setMessage(null);
    startLookup(async () => {
      const res = await callAction(lookupBarcode({ code }));
      if (!res) return;
      if (res.data.item) {
        stopCamera();
        setOpen(false);
        onFound(res.data.item);
      } else {
        setMessage(res.data.lookupTbc ? TBC_NOTE : "No food found for that barcode.");
      }
    });
  }

  async function startCamera() {
    setMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera("unavailable");
      return;
    }
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (!Detector) {
        setCamera("no-detector");
        return;
      }
      const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      setCamera("scanning");
      loopRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const found = await detector.detect(videoRef.current);
          if (found[0]?.rawValue) {
            if (loopRef.current) clearInterval(loopRef.current);
            loopRef.current = null;
            lookup(found[0].rawValue);
          }
        } catch {
          // A single failed frame is fine; keep scanning.
        }
      }, 500);
    } catch (e) {
      stopCamera();
      setCamera(e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "denied" : "unavailable");
    }
  }

  const manualValid = /^[0-9]{6,14}$/.test(manual.trim());

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          stopCamera();
          setCamera("idle");
          setMessage(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-12">
          <ScanBarcodeIcon aria-hidden /> Scan barcode
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scan a barcode</DialogTitle>
          <DialogDescription>Point your camera at the barcode, or type the number printed under it.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="overflow-hidden rounded-xl bg-black" hidden={camera !== "scanning" && camera !== "no-detector" && camera !== "starting"}>
            <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" aria-label="Camera preview" />
          </div>

          {camera === "idle" || camera === "starting" ? (
            <Button type="button" className="h-12" onClick={startCamera} disabled={camera === "starting"}>
              {camera === "starting" ? <Loader2Icon className="animate-spin" aria-hidden /> : null} Start camera
            </Button>
          ) : null}
          {camera === "denied" ? (
            <Alert>
              <AlertDescription>Camera access was blocked. You can allow it in your browser settings, or type the barcode number below.</AlertDescription>
            </Alert>
          ) : null}
          {camera === "unavailable" ? (
            <Alert>
              <AlertDescription>A camera isn&apos;t available here. Type the barcode number below instead.</AlertDescription>
            </Alert>
          ) : null}
          {camera === "no-detector" ? (
            <Alert>
              <AlertDescription>Live scanning isn&apos;t supported in this browser. Type the barcode number below instead.</AlertDescription>
            </Alert>
          ) : null}
          {camera === "scanning" ? <p className="text-center text-sm text-muted-foreground">Looking for a barcode…</p> : null}

          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (manualValid) lookup(manual.trim());
            }}
          >
            <Label htmlFor="barcode-manual">Barcode number</Label>
            <div className="flex gap-2">
              <Input id="barcode-manual" value={manual} onChange={(e) => setManual(e.target.value)} inputMode="numeric" placeholder="e.g. 9300633000001" className="h-12 text-base" />
              <Button type="submit" className="h-12" disabled={!manualValid || pending}>
                {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null} Look up
              </Button>
            </div>
          </form>

          {message ? (
            <Alert role="status">
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
