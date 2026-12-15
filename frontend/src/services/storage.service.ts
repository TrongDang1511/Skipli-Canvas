import axios from 'axios';
import { StorageFileItem, StorageApiResponse, GroupedSessionStorageItem, GroupedStorageApiResponse } from '../types/storage.types';
import { API_BASE_URL, STORAGE_KEYS } from '../config/env.config';

export class StorageService {
  private getAuthHeader() {
    const token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  public async getStorageFiles(): Promise<StorageFileItem[]> {
    try {
      const response = await axios.get<StorageApiResponse>(`${API_BASE_URL}/storage/files`, {
        headers: this.getAuthHeader(),
      });
      return response.data?.data || [];
    } catch (error) {
      console.warn('[StorageService] Failed to fetch storage files:', error);
      return [];
    }
  }

  public async getGroupedStorageFiles(): Promise<GroupedSessionStorageItem[]> {
    try {
      const response = await axios.get<GroupedStorageApiResponse>(`${API_BASE_URL}/storage/grouped`, {
        headers: this.getAuthHeader(),
      });
      return response.data?.data || [];
    } catch (error) {
      console.warn('[StorageService] Failed to fetch grouped storage files:', error);
      return [];
    }
  }

  public async downloadStorageFile(fileId: string, fileName?: string, versionId?: string): Promise<void> {
    try {
      const queryParam = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
      const response = await axios.get<{ success: boolean; downloadUrl: string; fileName: string }>(
        `${API_BASE_URL}/storage/files/${encodeURIComponent(fileId)}/download${queryParam}`,
        { headers: this.getAuthHeader() }
      );

      if (response.data?.downloadUrl) {
        const a = document.createElement('a');
        a.href = response.data.downloadUrl;
        a.download = response.data.fileName || fileName || 'index.html';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        throw new Error('No download URL returned');
      }
    } catch (error) {
      console.error('[StorageService] Download error:', error);
      alert('Unable to download HTML file. Please try again later!');
    }
  }

  public async deleteStorageFile(fileId: string): Promise<boolean> {
    try {
      const response = await axios.delete<{ success: boolean }>(`${API_BASE_URL}/storage/files/${fileId}`, {
        headers: this.getAuthHeader(),
      });
      return response.data?.success || false;
    } catch (error) {
      console.error('[StorageService] Delete storage file error:', error);
      return false;
    }
  }

  public async uploadPublicImage(
    imageBase64: string,
    folder: 'logos' | 'menus' | 'avatars' | 'gallery' | 'assets' = 'logos',
    sessionId?: string
  ): Promise<{ url: string; s3Key: string }> {
    try {
      const response = await axios.post<{
        success: boolean;
        data: { url: string; s3Key: string };
        message?: string;
      }>(
        `${API_BASE_URL}/storage/public-image`,
        {
          imageBase64,
          folder,
          ...(sessionId ? { sessionId } : {}),
        },
        { headers: this.getAuthHeader() }
      );
      if (!response.data?.data?.url || !response.data?.data?.s3Key) {
        throw new Error(response.data?.message || 'Upload failed');
      }
      return response.data.data;
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        const msg = error.response?.data?.message || error.message;
        throw new Error(msg || 'Failed to upload image');
      }
      throw error;
    }
  }

  public async inlineHtmlImages(html: string): Promise<string> {
    try {
      const response = await axios.post<{ success: boolean; data: { html: string } }>(
        `${API_BASE_URL}/storage/inline-images`,
        { html },
        { headers: this.getAuthHeader() }
      );
      return response.data?.data?.html || html;
    } catch (error) {
      console.warn('[StorageService] Failed to inline HTML images, using original HTML:', error);
      return html;
    }
  }
}

export const storageService = new StorageService();
