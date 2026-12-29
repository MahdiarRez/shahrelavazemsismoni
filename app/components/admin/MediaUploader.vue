<script setup lang="ts">
import { push } from "notivue";
import type { AdminImage } from "~~/shared/types/admin";
import { formatAdminNumber } from "~~/shared/utils/adminCurrency";

const props = defineProps<{
	mainImage: AdminImage | null;
	galleryImages: AdminImage[];
	uploading?: boolean;
}>();

const emit = defineEmits<{
	"update:mainImage": [value: AdminImage | null];
	"update:galleryImages": [value: AdminImage[]];
	"update:uploading": [value: boolean];
}>();

const ALLOWED_IMAGE_TYPES = new Set([
	"image/jpeg",
	"image/jpg",
	"image/png",
	"image/webp",
	"image/gif",
]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const { adminFetch, notifyError } = useAdminApi();
const isUploadingMain = ref(false);
const isUploadingGallery = ref(false);
const mainInputRef = ref<HTMLInputElement | null>(null);
const galleryInputRef = ref<HTMLInputElement | null>(null);

watch(
	[isUploadingMain, isUploadingGallery],
	([mainBusy, galleryBusy]) => {
		emit("update:uploading", mainBusy || galleryBusy);
	},
	{ immediate: true },
);

function validateImageFile(file: File): string | null {
	const mime = (file.type || "").toLowerCase();
	if (!mime || !ALLOWED_IMAGE_TYPES.has(mime)) {
		return `فرمت فایل «${file.name}» مجاز نیست (فقط JPG، PNG، WebP و GIF)`;
	}
	if (file.size > MAX_IMAGE_BYTES) {
		return `حجم فایل «${file.name}» بیشتر از ۸ مگابایت است`;
	}
	return null;
}

async function uploadSingleFile(file: File): Promise<AdminImage | null> {
	const formData = new FormData();
	formData.append("file", file);
	const res = await adminFetch<{ id: number; url: string; thumbnail_url?: string }>(
		"/api/admin/media",
		{
			method: "POST",
			body: formData,
		},
	);
	return { id: res.id, url: res.thumbnail_url || res.url };
}

async function onMainFileChange(event: Event) {
	const input = event.target as HTMLInputElement;
	const file = input.files?.[0];
	input.value = "";
	if (!file) return;

	const validationError = validateImageFile(file);
	if (validationError) {
		push.error(validationError);
		return;
	}

	isUploadingMain.value = true;
	try {
		const uploaded = await uploadSingleFile(file);
		if (uploaded) {
			emit("update:mainImage", uploaded);
			push.success("تصویر اصلی آپلود شد");
		}
	} catch (err) {
		notifyError(err, "آپلود تصویر اصلی ناموفق بود");
	} finally {
		isUploadingMain.value = false;
	}
}

async function onGalleryFilesChange(event: Event) {
	const input = event.target as HTMLInputElement;
	const files = Array.from(input.files || []);
	input.value = "";
	if (!files.length) return;

	const validFiles: File[] = [];
	const failedNames: string[] = [];
	for (const file of files) {
		const validationError = validateImageFile(file);
		if (validationError) {
			push.error(validationError);
			failedNames.push(file.name);
		} else {
			validFiles.push(file);
		}
	}
	if (!validFiles.length) return;

	isUploadingGallery.value = true;
	const next = [...props.galleryImages];
	let uploadedCount = 0;

	try {
		for (const file of validFiles) {
			try {
				const uploaded = await uploadSingleFile(file);
				if (uploaded) {
					next.push(uploaded);
					uploadedCount++;
				}
			} catch (err) {
				failedNames.push(file.name);
				notifyError(err, `آپلود فایل «${file.name}» ناموفق بود`);
			}
		}
	} finally {
		if (uploadedCount > 0) {
			emit("update:galleryImages", next);
		}
		isUploadingGallery.value = false;
	}

	if (uploadedCount > 0 && failedNames.length === 0) {
		push.success("تصاویر گالری آپلود شدند");
	} else if (uploadedCount > 0 && failedNames.length > 0) {
		push.warning(
			`${formatAdminNumber(uploadedCount)} تصویر ذخیره شد؛ آپلود ${formatAdminNumber(failedNames.length)} فایل ناموفق بود`,
		);
	}
}

function removeGalleryImage(index: number) {
	const next = props.galleryImages.filter((_, idx) => idx !== index);
	emit("update:galleryImages", next);
}

function promoteToMain(index: number) {
	const chosen = props.galleryImages[index];
	if (!chosen) return;
	const remaining = props.galleryImages.filter((_, idx) => idx !== index);
	if (props.mainImage) {
		remaining.unshift(props.mainImage);
	}
	emit("update:mainImage", chosen);
	emit("update:galleryImages", remaining);
}
</script>

<template>
	<div class="space-y-5 min-w-0">
		<!-- Main Image -->
		<div class="space-y-2.5">
			<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
				تصویر اصلی محصول
			</label>

			<input
				ref="mainInputRef"
				type="file"
				accept="image/jpeg,image/png,image/webp,image/gif"
				class="hidden"
				@change="onMainFileChange" />

			<!-- Existing Main Image Preview + Controls -->
			<div v-if="mainImage?.url" class="flex flex-col sm:flex-row sm:items-center gap-3.5">
				<div
					class="w-28 h-28 sm:w-24 sm:h-24 aspect-square rounded-2xl border border-neutral-200/80 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 overflow-hidden flex items-center justify-center relative shrink-0">
					<img
						:src="mainImage.url"
						alt="تصویر اصلی محصول"
						class="w-full h-full object-cover" />
					<div
						v-if="isUploadingMain"
						class="absolute inset-0 bg-black/60 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-white px-2 text-center">
						<UIcon name="i-svg-spinners-90-ring-with-bg" size="22" aria-hidden="true" />
						<span class="text-[11px] font-medium">در حال آپلود...</span>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-2 flex-1 min-w-0">
					<button
						type="button"
						:disabled="isUploadingMain"
						@click="mainInputRef?.click()"
						class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition disabled:opacity-50">
						<UIcon name="i-iconamoon-cloud-upload-duotone" size="17" aria-hidden="true" />
						<span>{{ isUploadingMain ? "در حال آپلود..." : "تغییر تصویر" }}</span>
					</button>
					<button
						type="button"
						:disabled="isUploadingMain"
						@click="emit('update:mainImage', null)"
						class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 transition disabled:opacity-50">
						<UIcon name="i-iconamoon-trash-light" size="16" aria-hidden="true" />
						<span>حذف</span>
					</button>
				</div>
			</div>

			<!-- Touch-Friendly Empty Dropzone for Main Image -->
			<button
				v-else
				type="button"
				:disabled="isUploadingMain"
				@click="mainInputRef?.click()"
				class="relative w-full min-h-[120px] p-4 rounded-2xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50/80 dark:bg-neutral-800/40 hover:border-[#23a26d]/60 dark:hover:border-[#40d195]/60 hover:bg-neutral-100/70 dark:hover:bg-neutral-800/70 flex flex-col items-center justify-center gap-2 text-center transition disabled:opacity-60">
				<span class="w-10 h-10 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 flex items-center justify-center shadow-sm">
					<UIcon
						:name="isUploadingMain ? 'i-svg-spinners-90-ring-with-bg' : 'i-iconamoon-cloud-upload-duotone'"
						size="20"
						aria-hidden="true" />
				</span>
				<div class="space-y-0.5">
					<div class="text-xs sm:text-sm font-semibold text-neutral-800 dark:text-neutral-200">
						{{ isUploadingMain ? "در حال آپلود تصویر اصلی..." : "انتخاب تصویر اصلی محصول" }}
					</div>
					<div class="text-[11px] text-neutral-500 dark:text-neutral-400">
						JPG، PNG، WebP یا GIF — حداکثر ۸ مگابایت
					</div>
				</div>
			</button>
		</div>

		<!-- Gallery Images -->
		<div class="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
			<div class="flex items-center justify-between gap-2">
				<label class="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
					گالری تصاویر
				</label>
				<input
					ref="galleryInputRef"
					type="file"
					multiple
					accept="image/jpeg,image/png,image/webp,image/gif"
					class="hidden"
					@change="onGalleryFilesChange" />
				<button
					type="button"
					:disabled="isUploadingGallery"
					@click="galleryInputRef?.click()"
					class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition disabled:opacity-50 shrink-0">
					<UIcon
						:name="isUploadingGallery ? 'i-svg-spinners-90-ring-with-bg' : 'i-iconamoon-sign-plus-bold'"
						size="15"
						aria-hidden="true" />
					<span>{{ isUploadingGallery ? "در حال آپلود..." : "افزودن به گالری" }}</span>
				</button>
			</div>

			<!-- Gallery Upload Progress Banner -->
			<div
				v-if="isUploadingGallery"
				role="status"
				class="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-medium text-emerald-700 dark:text-emerald-300">
				<UIcon name="i-svg-spinners-90-ring-with-bg" size="16" class="shrink-0" aria-hidden="true" />
				<span>در حال آپلود تصاویر گالری... لطفاً تا پایان عملیات صبر کنید.</span>
			</div>

			<!-- Responsive Gallery Grid (2 -> 3 -> 4 cols) -->
			<div
				v-if="galleryImages.length"
				class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
				<div
					v-for="(img, idx) in galleryImages"
					:key="`${img.id}-${idx}`"
					class="group relative aspect-square rounded-2xl overflow-hidden border border-neutral-200/80 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800">
					<img :src="img.url" alt="تصویر گالری محصول" class="w-full h-full object-cover" />

					<!-- Always visible on mobile, hover/focus reveal on sm+ -->
					<div
						class="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/80 via-black/55 to-transparent flex items-center justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition">
						<button
							type="button"
							title="تنظیم به‌عنوان تصویر اصلی"
							@click="promoteToMain(idx)"
							class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-2.5 rounded-xl sm:rounded-lg text-[11px] font-semibold bg-emerald-500/30 text-emerald-100 hover:bg-emerald-500/50 backdrop-blur-sm transition">
							اصلی
						</button>
						<button
							type="button"
							aria-label="حذف تصویر از گالری"
							title="حذف"
							@click="removeGalleryImage(idx)"
							class="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-xl sm:rounded-lg bg-red-500/35 text-red-50 hover:bg-red-500/55 backdrop-blur-sm transition">
							<UIcon name="i-iconamoon-close-bold" size="15" aria-hidden="true" />
						</button>
					</div>
				</div>
			</div>

			<button
				v-else
				type="button"
				:disabled="isUploadingGallery"
				@click="galleryInputRef?.click()"
				class="w-full min-h-[76px] p-3.5 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/30 hover:border-neutral-300 dark:hover:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400 flex items-center justify-center gap-2 transition disabled:opacity-50">
				<UIcon name="i-iconamoon-file-image-duotone" size="18" aria-hidden="true" />
				<span>تصویری در گالری نیست — برای افزودن ضربه بزنید</span>
			</button>
		</div>
	</div>
</template>
