"use client";

import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AudioLines,
  Camera,
  FileAudio,
  FileText,
  FileVideo,
  Mic,
  MicOff,
  Paperclip,
  Play,
  Send,
  Square,
  Video,
  X,
} from "lucide-react";
import {
  AudioSymptomRecorderHandle,
  isAudioRecordingSupported,
  startAudioSymptomRecorder,
} from "@/lib/audio-recorder";
import { formatFileSize } from "@/lib/case-helpers";
import { isUnpreviewableHeic } from "@/lib/image-compress";
import {
  formatMediaDuration,
  MAX_AUDIO_RECORD_SECONDS,
} from "@/lib/media-helpers";
import {
  isSpeechRecognitionSupported,
  startThaiSpeechRecognition,
} from "@/lib/speech";
import { FileAttachment, RepairCategory } from "@/types/repair";

export interface ChatComposerHandle {
  triggerPhoto: () => void;
  triggerVideo: () => void;
  triggerAudioRecord: () => void;
  triggerFile: () => void;
}

interface ChatComposerProps {
  input: string;
  onInputChange: (val: string) => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  composerRef?: React.Ref<ChatComposerHandle>;
  attachments: FileAttachment[];
  onFilesSelected: (files: FileList | File[]) => void;
  onRemoveAttachment: (index: number) => void;
  onPreviewImage?: (image: { src: string; name: string }) => void;
  onVoiceError?: (message: string) => void;
  onSend: (overrideText?: string) => void;
  isLoading: boolean;
  hasMessages: boolean;
  activeCategory?: RepairCategory;
  className?: string;
}

const emptySubscribe = () => () => {};
const AUDIO_METER_WEIGHTS = [0.4, 0.65, 0.9, 1, 0.72, 0.48];

const QUICK_CHIPS = [
  "ทำเสร็จแล้วครับ",
  "ไม่มีเครื่องมือวัด มีวิธีเช็กด้วยตาเปล่าไหม",
  "ขอรายละเอียดอะไหล่และราคาเพิ่ม",
];

const CATEGORY_PLACEHOLDERS: Record<RepairCategory, string> = {
  automotive: "พิมพ์อาการรถ/มอเตอร์ไซค์ หรือแนบภาพหน้าปัด/ห้องเครื่อง...",
  appliance: "พิมพ์อาการแอร์/เครื่องใช้ไฟฟ้า หรือถ่ายป้ายสเปก/โค้ด Error...",
  electronics: "พิมพ์อาการคอม/มือถือ หรือแนบภาพ/ไฟล์ Log...",
  home_office: "พิมพ์อาการปรินเตอร์/ไฟบ้าน หรือถ่ายรูปจุดที่เสีย...",
};

function ComposerImagePreview({
  att,
  onPreviewImage,
}: {
  att: FileAttachment;
  onPreviewImage?: (image: { src: string; name: string }) => void;
}) {
  const [failed, setFailed] = useState(false);
  const imageSrc = att.previewUrl || att.dataUrl;
  const unpreviewable =
    !imageSrc || failed || isUnpreviewableHeic(att.mimeType, att.name);

  if (unpreviewable) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200 pr-7">
        <Camera className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
        <span className="truncate max-w-[140px]">{att.name}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onPreviewImage?.({ src: imageSrc, name: att.name })}
      className="block rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden cursor-zoom-in hover:border-orange-400 transition-colors"
      title="คลิกเพื่อขยายรูป"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt={att.name}
        onError={() => setFailed(true)}
        className="h-20 w-20 object-cover"
      />
    </button>
  );
}

export default function ChatComposer({
  input,
  onInputChange,
  textareaRef,
  composerRef,
  attachments,
  onFilesSelected,
  onRemoveAttachment,
  onPreviewImage,
  onVoiceError,
  onSend,
  isLoading,
  hasMessages,
  activeCategory,
  className,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const audioRecorderRef = useRef<AudioSymptomRecorderHandle | null>(null);
  const startingAudioRef = useRef(false);
  const latestInputRef = useRef(input);

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);

  const sttSupported = useSyncExternalStore(
    emptySubscribe,
    isSpeechRecognitionSupported,
    () => false
  );
  const audioRecordingSupported = useSyncExternalStore(
    emptySubscribe,
    isAudioRecordingSupported,
    () => false
  );

  useEffect(() => {
    latestInputRef.current = input;
  }, [input]);

  // Auto-grow textarea height smoothly up to 144px
  useEffect(() => {
    const el = internalTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(144, Math.max(40, el.scrollHeight))}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      audioRecorderRef.current?.cancel();
    };
  }, []);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setIsListening(false);
    setInterimTranscript("");
  }, []);

  const cancelAudioRecording = useCallback(() => {
    audioRecorderRef.current?.cancel();
    audioRecorderRef.current = null;
    startingAudioRef.current = false;
    setIsRecordingAudio(false);
    setAudioSeconds(0);
    setAudioLevel(0);
  }, []);

  const stopAudioRecording = useCallback(() => {
    audioRecorderRef.current?.stop();
    audioRecorderRef.current = null;
    startingAudioRef.current = false;
    setIsRecordingAudio(false);
    setAudioLevel(0);
  }, []);

  const handleStartAudioRecording = useCallback(async () => {
    if (isLoading || startingAudioRef.current || isRecordingAudio) return;
    if (isListening) {
      stopListening();
    }

    startingAudioRef.current = true;
    const handle = await startAudioSymptomRecorder({
      maxSeconds: MAX_AUDIO_RECORD_SECONDS,
      onDuration: (seconds) => setAudioSeconds(seconds),
      onLevel: (level) => setAudioLevel(level),
      onComplete: (file) => {
        audioRecorderRef.current = null;
        startingAudioRef.current = false;
        setIsRecordingAudio(false);
        setAudioSeconds(0);
        setAudioLevel(0);
        onFilesSelected([file]);
      },
      onError: (msg) => {
        audioRecorderRef.current = null;
        startingAudioRef.current = false;
        setIsRecordingAudio(false);
        setAudioSeconds(0);
        setAudioLevel(0);
        onVoiceError?.(msg);
      },
    });

    startingAudioRef.current = false;
    if (handle) {
      audioRecorderRef.current = handle;
      setIsRecordingAudio(true);
      setAudioSeconds(0);
      setAudioLevel(0);
    }
  }, [
    isListening,
    isLoading,
    isRecordingAudio,
    onFilesSelected,
    onVoiceError,
    stopListening,
  ]);

  useImperativeHandle(
    composerRef,
    () => ({
      triggerPhoto: () => cameraInputRef.current?.click(),
      triggerVideo: () => videoInputRef.current?.click(),
      triggerAudioRecord: () => {
        if (isRecordingAudio) return;
        if (audioRecordingSupported) {
          void handleStartAudioRecording();
        } else {
          fileInputRef.current?.click();
        }
      },
      triggerFile: () => fileInputRef.current?.click(),
    }),
    [audioRecordingSupported, handleStartAudioRecording, isRecordingAudio]
  );

  const handleToggleVoice = () => {
    if (isListening) {
      stopListening();
      return;
    }
    if (isRecordingAudio) {
      cancelAudioRecording();
    }

    setIsListening(true);
    setInterimTranscript("");
    const session = startThaiSpeechRecognition({
      onInterim: (text) => setInterimTranscript(text),
      onFinal: (finalChunk) => {
        const current = latestInputRef.current.trim();
        const combined = current ? `${current} ${finalChunk}` : finalChunk;
        latestInputRef.current = combined;
        onInputChange(combined);
      },
      onEnd: () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimTranscript("");
      },
      onError: (msg) => {
        onVoiceError?.(msg);
      },
    });

    if (session) {
      recognitionRef.current = session;
    } else {
      setIsListening(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      onFilesSelected(e.target.files);
    }
    e.target.value = "";
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        const f = items[i].getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      onFilesSelected(pastedFiles);
    }
  };

  const triggerSend = (overrideText?: string) => {
    if (isRecordingAudio) return;
    if (isListening) {
      stopListening();
    }
    onSend(overrideText);
  };

  const setMergedTextareaRef = (el: HTMLTextAreaElement | null) => {
    internalTextareaRef.current = el;
    if (textareaRef) {
      textareaRef.current = el;
    }
  };

  const formattedAudioTime = formatMediaDuration(audioSeconds) || "0:00";
  const maxAudioTime = formatMediaDuration(MAX_AUDIO_RECORD_SECONDS) || "1:00";
  const placeholder = activeCategory
    ? CATEGORY_PLACEHOLDERS[activeCategory]
    : "พิมพ์อาการ หรือแนบภาพ / วิดีโอ / อัดเสียงเครื่องส่งมา...";

  return (
    <footer
      className={`bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 py-2 sm:py-2.5 shrink-0 ${
        className || ""
      }`}
    >
      <div className="max-w-4xl mx-auto space-y-2">
        {hasMessages && !input.trim() && !isRecordingAudio && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isLoading}
                onClick={() => onInputChange(chip)}
                className="min-h-[34px] px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-orange-50 dark:hover:bg-orange-950/60 hover:text-orange-700 dark:hover:text-orange-300 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0 transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {isListening && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse shrink-0" />
              <span className="font-semibold shrink-0">
                กำลังฟังเสียงภาษาไทย...
              </span>
              {interimTranscript && (
                <span className="truncate text-rose-700 dark:text-rose-300 italic">
                  &quot;{interimTranscript}&quot;
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={stopListening}
              className="min-h-[32px] px-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:underline shrink-0"
            >
              หยุดฟัง
            </button>
          </div>
        )}

        {isRecordingAudio && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-900 dark:text-rose-100">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-2">
                  <span>กำลังอัดเสียงอาการ...</span>
                  <span className="font-mono text-[11px] text-rose-700 dark:text-rose-300">
                    {formattedAudioTime} / {maxAudioTime}
                  </span>
                </div>
              </div>
              <div
                className="flex items-center gap-0.5 h-4 shrink-0"
                aria-hidden="true"
              >
                {AUDIO_METER_WEIGHTS.map((weight, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-rose-500 transition-all duration-75"
                    style={{
                      height: `${Math.max(
                        4,
                        Math.round(4 + audioLevel * weight * 12)
                      )}px`,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 ml-auto shrink-0">
              <button
                type="button"
                onClick={cancelAudioRecording}
                className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={stopAudioRecording}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>หยุดและแนบเสียง</span>
              </button>
            </div>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {attachments.map((att, idx) => {
              const audioSrc = att.previewUrl || att.dataUrl;
              const durationLabel = formatMediaDuration(att.durationSec);

              return (
                <div
                  key={att.id || `${att.name}-${idx}`}
                  className="relative inline-flex items-center"
                >
                  {att.kind === "image" ? (
                    <ComposerImagePreview
                      att={att}
                      onPreviewImage={onPreviewImage}
                    />
                  ) : att.kind === "video" ? (
                    <div className="relative h-20 w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 overflow-hidden flex items-center justify-center">
                      {att.thumbnailDataUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={att.thumbnailDataUrl}
                          alt={att.name}
                          className="h-full w-full object-cover opacity-85"
                        />
                      ) : (
                        <FileVideo className="w-7 h-7 text-orange-400" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex flex-col justify-between p-1.5">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/60 text-white self-start">
                          <Play className="w-3 h-3 fill-current" />
                        </span>
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-white">
                          <span>{durationLabel || "วิดีโอ"}</span>
                          <span className="text-slate-200 font-normal">
                            {formatFileSize(att.size)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : att.kind === "audio" ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 pr-7 space-y-1">
                      <div className="flex items-center gap-2 max-w-[210px] sm:max-w-[230px]">
                        <FileAudio className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span className="font-semibold truncate">
                          {att.name}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          {durationLabel
                            ? `${durationLabel} · ${formatFileSize(att.size)}`
                            : formatFileSize(att.size)}
                        </span>
                      </div>
                      {audioSrc && (
                        <audio
                          controls
                          preload="metadata"
                          src={audioSrc}
                          className="h-8 w-44 sm:w-52"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 pr-7">
                      <FileText className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" />
                      <div className="max-w-[180px]">
                        <div className="font-semibold truncate">{att.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatFileSize(att.size)}
                        </div>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(idx)}
                    className="absolute -top-2.5 -right-2.5 w-7 h-7 rounded-full bg-slate-900 dark:bg-slate-700 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow"
                    title="ลบไฟล์นี้"
                    aria-label={`ลบ ${att.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-2 sm:px-3 focus-within:border-orange-500 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-orange-500/20 transition-all space-y-2">
          <input
            ref={fileInputRef}
            id="fixit-file-upload"
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.csv,.json,.log,.md,.xml,.yaml,.yml,.ini,audio/*,video/*"
            onChange={handleFileUpload}
            className="sr-only"
          />
          <input
            ref={cameraInputRef}
            id="fixit-camera-upload"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="sr-only"
          />
          <input
            ref={videoInputRef}
            id="fixit-video-upload"
            type="file"
            accept="video/*"
            capture="environment"
            onChange={handleFileUpload}
            className="sr-only"
          />

          <textarea
            ref={setMergedTextareaRef}
            rows={1}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                triggerSend();
              }
            }}
            placeholder={placeholder}
            className="w-full bg-transparent pt-0.5 pb-0.5 px-1 text-base sm:text-sm leading-snug text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none max-h-36"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              <label
                htmlFor="fixit-camera-upload"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-orange-700 dark:hover:text-orange-400 hover:border-orange-300 transition-colors shrink-0 cursor-pointer ${
                  isLoading ? "pointer-events-none opacity-40" : ""
                }`}
                title="ถ่ายรูปจุดเสียหน้างานทันที"
              >
                <Camera className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>รูป</span>
              </label>

              <label
                htmlFor="fixit-video-upload"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-orange-700 dark:hover:text-orange-400 hover:border-orange-300 transition-colors shrink-0 cursor-pointer ${
                  isLoading ? "pointer-events-none opacity-40" : ""
                }`}
                title="ถ่ายวิดีโออาการเสีย (เห็นภาพ + ได้ยินเสียง)"
              >
                <Video className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>วิดีโอ</span>
              </label>

              {audioRecordingSupported && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    if (isRecordingAudio) {
                      stopAudioRecording();
                    } else {
                      void handleStartAudioRecording();
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
                    isRecordingAudio
                      ? "bg-rose-600 border-rose-600 text-white hover:bg-rose-700"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-orange-700 dark:hover:text-orange-400 hover:border-orange-300"
                  } disabled:opacity-40`}
                  title={
                    isRecordingAudio
                      ? "หยุดอัดเสียงอาการ"
                      : "อัดเสียงเครื่องหรืออาการให้ AI ฟัง (สูงสุด 60 วินาที)"
                  }
                >
                  {isRecordingAudio ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <AudioLines className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  )}
                  <span>{isRecordingAudio ? "หยุดอัด" : "อัดเสียง"}</span>
                </button>
              )}

              <label
                htmlFor="fixit-file-upload"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-orange-700 dark:hover:text-orange-400 hover:border-orange-300 transition-colors shrink-0 cursor-pointer ${
                  isLoading ? "pointer-events-none opacity-40" : ""
                }`}
                title="เลือกไฟล์ได้หลายรายการ: รูปภาพ, วิดีโอ, เสียง, PDF คู่มือ หรือไฟล์ Log"
              >
                <Paperclip className="w-4 h-4" />
                <span className="hidden sm:inline">ไฟล์</span>
              </label>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {sttSupported && (
                <button
                  type="button"
                  disabled={isLoading || isRecordingAudio}
                  onClick={handleToggleVoice}
                  className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                    isListening
                      ? "bg-rose-600 text-white hover:bg-rose-700"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400"
                  } disabled:opacity-40`}
                  title={
                    isListening
                      ? "หยุดรับเสียงพูด"
                      : "พูดแทนการพิมพ์ (แปลงเสียงพูดเป็นข้อความ)"
                  }
                  aria-label={isListening ? "หยุดรับเสียงพูด" : "พูดแทนการพิมพ์"}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={
                  isLoading ||
                  isRecordingAudio ||
                  (!input.trim() && attachments.length === 0)
                }
                onClick={() => triggerSend()}
                className="w-11 h-11 rounded-xl bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors shrink-0 shadow-xs"
                title="ส่ง"
                aria-label="ส่งข้อความวิเคราะห์"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <p className="hidden sm:block text-[11px] text-slate-400 dark:text-slate-500 px-1">
          * ตรวจสอบความปลอดภัยก่อนลงมือซ่อมทุกครั้ง
          หากเสี่ยงอันตรายควรเรียกช่างผู้เชี่ยวชาญ
        </p>
      </div>
    </footer>
  );
}
