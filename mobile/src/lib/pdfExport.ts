import { Platform } from "react-native";
import type { User } from "firebase/auth";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { webApiBaseUrl } from "@/lib/firebase";

export async function downloadAndSharePdf(
  user: User | null,
  url: string,
  filename: string,
  title: string,
) {
  if (!user) throw new Error("Please sign in again and retry the export.");
  const idToken = await user.getIdToken();
  const headers = { Authorization: `Bearer ${idToken}` };
  const downloadUrl = `${webApiBaseUrl}${url}`;

  if (Platform.OS === "web") {
    const response = await fetch(downloadUrl, { headers });
    if (!response.ok) throw new Error("Could not create the PDF. Please try again.");
    const blobUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return;
  }

  const directory = FileSystem.cacheDirectory;
  if (!directory) throw new Error("The app could not access temporary file storage.");
  const fileUri = `${directory}${filename}`;
  await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
  const result = await FileSystem.downloadAsync(downloadUrl, fileUri, { headers });
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
    throw new Error("Could not create the PDF. Please try again.");
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error(`PDF saved to ${result.uri}, but sharing is unavailable on this device.`);
  }
  await Sharing.shareAsync(result.uri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: title,
  });
}
