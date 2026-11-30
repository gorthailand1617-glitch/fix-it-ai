"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  FileAudio,
  FileText,
  FileVideo,
  RotateCcw,
} from "lucide-react";
import DiagnosticCard from "@/components/DiagnosticCard";
import DiagnosticSkeleton from "@/components/DiagnosticSkeleton";
import {
  formatFileSize,
  normalizeMessageAttachments,
} from "@/lib/case-helpers";
import { isUnpreviewableHeic } from "@/lib/image-compress";
import { formatMediaDuration } from "@/lib/media-helpers";
import {
  ChatMessage,
  DiagnosticResponse,
  FileAttachment,
  LoadingProgress,
  RepairCategory,
} from "@/types/repair";

interface ChatMessageListProps {
  messages: ChatMessage[];
  category?: RepairCategory;
  isLoading: boolean;
  loadingProgress?: LoadingProgress | null;
  completedSteps?: Record<string, boolean>;
  acknowledgedSafety?: Record<string, boolean>;
  onCancelLoading?: () => void;
  onRetryMessage?: (errorMessageId: string) => void;
  onToggleStep?: (stepKey: string) => void;
  onToggleSafetyAck?: (messageId: string) => void;
  onQuickReply: (prefix: string) => void;
  onQuickSend?: (text: string) => void;
  onPreviewImage?: (image: { src: string; name: string }) => void;
  activeWizardMsgId?: string;
  activeWizardCount?: number;
  onFocusWizard?: () => void;
  onOpenFieldMode?: (
    data: DiagnosticResponse,
    messageId?: string,
    initialStepIndex?: number
  ) => void;
}

function UserImageThumbnail({
  img,
  onPreviewImage,
}: {
  img: FileAttachment;
  onPreviewImage?: (image: { src: string; name: string }) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const imgSrc = img.previewUrl || img.dataUrl;
  const unpreviewable = !imgSrc || imgFailed || isUnpreviewableHeic(img.mimeType, img.name);

  if (unpreviewable) {
    return (
      <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-xs text-slate-200 flex items-center gap-2">
        <Camera className="w-4 h-4 text-orange-400 shrink-0" />
        <span className="truncate">
          {imgSrc
            ? `รูปภาพ (${img.name})`
            : `รูปภาพที่ส่งวิเคราะห์แล้ว (${img.name})`}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() =>
        onPreviewImage?.({
          src: imgSrc,
          name: img.name || "image.png",
        })
      }
      className="group relative block rounded-xl overflow-hidden bg-black/20 cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-orange-400"
      title="คลิกเพื่อขยายรูป"
    >
      {/* Inline base64 or session object URL — next/image cannot optimize local blobs */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imgSrc}
        alt={img.name || "รูปประกอบอาการ"}
        onError={() => setImgFailed(true)}
        className="max-h-56 w-full object-cover group-hover:opacity-90 transition-opacity"
      />
    </button>
  );
}

function ChatMessageList({
  messages,
  category,
  isLoading,
  loadingProgress,
  completedSteps,
  acknowledgedSafety,
  onCancelLoading,
  onRetryMessage,
  onToggleStep,
  onToggleSafetyAck,
  onQuickReply,
  onQuickSend,
  onPreviewImage,
  activeWizardMsgId,
  activeWizardCount,
  onFocusWizard,
  onOpenFieldMode,
}: ChatMessageListProps) {
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isLoading, loadingProgress?.previewHeadline]);

  return (
    <>
      {messages.map((msg) => {
        if (msg.role === "user") {
          const msgAtts = normalizeMessageAttachments(msg);
          const images = msgAtts.filter((a) => a.kind === "image");
          const videos = msgAtts.filter((a) => a.kind === "video");
          const audios = msgAtts.filter((a) => a.kind === "audio");
          const docs = msgAtts.filter(
            (a) =>
              a.kind !== "image" && a.kind !== "video" && a.kind !== "audio"
          );

          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[92%] sm:max-w-[75%] rounded-2xl rounded-tr-xs bg-slate-900 dark:bg-slate-800 text-white px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xs space-y-2 border border-transparent dark:border-slate-700">
                {images.length > 0 && (
                  <div
                    className={`grid gap-2 ${
                      images.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    {images.map((img, i) => (
                      <UserImageThumbnail
                        key={img.id || i}
                        img={img}
                        onPreviewImage={onPreviewImage}
                      />
                    ))}
                  </div>
                )}

                {videos.map((vid, i) => {
                  const videoSrc = vid.previewUrl || vid.dataUrl;
                  const durationLabel = formatMediaDuration(vid.durationSec);
                  return (
                    <div
                      key={vid.id || i}
                      className="rounded-xl bg-white/10 border border-white/15 overflow-hidden text-xs"
                    >
                      {videoSrc ? (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          poster={vid.thumbnailDataUrl}
                          src={videoSrc}
                          className="w-full max-h-64 rounded-t-xl bg-black"
                        />
                      ) : vid.thumbnailDataUrl ? (
                        <div className="relative bg-black">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={vid.thumbnailDataUrl}
                            alt={vid.name}
                            className="w-full max-h-48 object-cover opacity-75"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                            <span className="px-2.5 py-1 rounded-full bg-black/70 text-[11px] font-medium text-white">
                              วิดีโอที่ส่งวิเคราะห์แล้ว
                            </span>
                          </div>
                        </div>
                      ) : null}

                      <div className="flex items-center gap-2 px-3 py-2">
                        <FileVideo className="w-4 h-4 text-orange-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">
                            {vid.name}
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {durationLabel
                              ? `${durationLabel} · ${formatFileSize(vid.size)}`
                              : formatFileSize(vid.size)}
                            {!videoSrc && !vid.thumbnailDataUrl
                              ? " · วิดีโอที่ส่งวิเคราะห์แล้ว"
                              : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {audios.map((aud, i) => {
                  const audioSrc = aud.previewUrl || aud.dataUrl;
                  const durationLabel = formatMediaDuration(aud.durationSec);
                  return (
                    <div
                      key={aud.id || i}
                      className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs space-y-1.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileAudio className="w-4 h-4 text-orange-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">
                            {aud.name}
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {durationLabel
                              ? `${durationLabel} · ${formatFileSize(aud.size)}`
                              : formatFileSize(aud.size)}
                          </div>
                        </div>
                      </div>
                      {audioSrc ? (
                        <audio
                          controls
                          preload="metadata"
                          src={audioSrc}
                          className="w-full h-9"
                        />
                      ) : (
                        <div className="text-[11px] text-slate-300">
                          ไฟล์เสียงที่ส่งวิเคราะห์แล้ว
                        </div>
                      )}
                    </div>
                  );
                })}

                {docs.map((att, i) => (
                  <div
                    key={att.id || i}
                    className="flex items-center gap-2.5 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs"
                  >
                    <FileText className="w-4 h-4 text-orange-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{att.name}</div>
                      <div className="text-[11px] text-slate-300">
                        {formatFileSize(att.size)}
                      </div>
                    </div>
                  </div>
                ))}

                <p className="text-sm whitespace-pre-wrap leading-relaxed">
                  {msg.text}
                </p>
              </div>
            </div>
          );
        }

        return (
          <div key={msg.id} className="flex justify-start">
            <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-5 shadow-xs">
              {msg.diagnostic ? (
                <DiagnosticCard
                  data={msg.diagnostic}
                  category={category}
                  isDemo={msg.isDemo}
                  modelUsed={msg.modelUsed}
                  messageId={msg.id}
                  completedSteps={completedSteps}
                  onToggleStep={onToggleStep}
                  safetyAcknowledged={Boolean(acknowledgedSafety?.[msg.id])}
                  onToggleSafetyAck={onToggleSafetyAck}
                  onQuickReply={onQuickReply}
                  onQuickSend={onQuickSend}
                  isLoading={isLoading}
                  wizardQuestionCount={
                    msg.id === activeWizardMsgId ? activeWizardCount : 0
                  }
                  onFocusWizard={
                    msg.id === activeWizardMsgId ? onFocusWizard : undefined
                  }
                  onOpenFieldMode={onOpenFieldMode}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-rose-600 dark:text-rose-400 leading-relaxed">
                    {msg.text}
                  </p>
                  {!isLoading && onRetryMessage && (
                    <button
                      type="button"
                      onClick={() => onRetryMessage(msg.id)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 hover:bg-orange-100 transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>ลองวิเคราะห์ใหม่</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {isLoading && (
        <DiagnosticSkeleton
          loadingProgress={loadingProgress}
          onCancelLoading={onCancelLoading}
        />
      )}

      <div ref={chatEndRef} />
    </>
  );
}

export default React.memo(ChatMessageList);
