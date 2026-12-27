<script setup lang="ts">
import { push } from "notivue";
import type { AdminImage } from "~~/shared/types/admin";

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
			`${uploadedCount} تصویر ذخیره شد؛ آپلود ${failedNames.length} فایل ناموفق بود`,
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
	<div class="space-y-4">
		<!-- Main Image -->
		<div>
			<label class="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-2">
				تصویر اصلی محصول
			</label>
			<div class="flex items-center gap-4">
				<div
					class="w-24 h-28 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 overflow-hidden flex items-center justify-center relative shrink-0">
					<img
						v-if="mainImage?.url"
						:src="mainImage.url"
						alt="تصویر محصول"
						class="w-full h-full object-cover" />
					<UIcon
						v-else
						name="i-iconamoon-file-image-duotone"
						size="28"
						class="text-neutral-400" />
					<div
						v-if="isUploadingMain"
						class="absolute inset-0 bg-black/50 flex items-center justify-center">
						<UIcon name="i-svg-spinners-90-ring-with-bg" size="24" class="text-white" />
					</div>
				</div>

				<div class="flex flex-wrap gap-2">
					<input
						ref="mainInputRef"
						type="file"
						accept="image/jpeg,image/png,image/webp,image/gif"
						class="hidden"
						@change="onMainFileChange" />
					<button
						type="button"
						:disabled="isUploadingMain"
						@click="mainInputRef?.click()"
						class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition disabled:opacity-50">
						<UIcon name="i-iconamoon-cloud-upload-duotone" size="16" />
						<span>{{ mainImage ? "تغییر تصویر" : "انتخاب تصویر" }}</span>
					</button>
					<button
						v-if="mainImage"
						type="button"
						@click="emit('update:mainImage', null)"
						class="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 transition">
						<UIcon name="i-iconamoon-trash-light" size="15" />
						<span>حذف</span>
					</button>
				</div>
			</div>
		</div>

		<!-- Gallery Images -->
		<div>
			<div class="flex items-center justify-between mb-2">
				<label class="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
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
					class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition disabled:opacity-50">
					<UIcon
						:name="isUploadingGallery ? 'i-svg-spinners-90-ring-with-bg' : 'i-iconamoon-sign-plus-bold'"
						size="14" />
					<span>افزودن به گالری</span>
				</button>
			</div>

			<div v-if="galleryImages.length" class="flex flex-wrap gap-2.5">
				<div
					v-for="(img, idx) in galleryImages"
					:key="`${img.id}-${idx}`"
					class="group relative w-20 h-24 rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800">
					<img :src="img.url" alt="" class="w-full h-full object-cover" />
					<div
						class="absolute inset-x-0 bottom-0 p-1 bg-black/65 flex items-center justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition">
						<button
							type="button"
							title="تنظیم به‌عنوان تصویر اصلی"
							@click="promoteToMain(idx)"
							class="text-[10px] text-emerald-300 hover:text-emerald-200 px-1">
							اصلی
						</button>
						<button
							type="button"
							title="حذف"
							@click="removeGalleryImage(idx)"
							class="text-red-300 hover:text-red-200 p-0.5">
							<UIcon name="i-iconamoon-close-bold" size="13" />
						</button>
					</div>
				</div>
			</div>
			<p v-else class="text-xs text-neutral-400">
				تصویری در گالری وجود ندارد.
			</p>
		</div>
	</div>
</template>
