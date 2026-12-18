import { Button } from "@Biz4kit/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Trash2 } from "lucide-react";
import { useRef } from "react";
import type { ChangeEvent } from "react";

import { checkPhotoFile } from "@/lib/catalog";
import { readBase64 } from "@/lib/pay";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { Item } from "@/lib/sale-loop-api";

import { ErrorLine } from "./parts";

// Up to four photos per item (D87). Local-disk storage in dev; S3 later (D31).
export const MAX_PHOTOS = 4;

export function ItemPhotos({ item, slug }: { item: Item; slug: string }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: loopKeys.catalog(slug) });
  const add = useMutation({
    mutationFn: async (file: File) => {
      const why = checkPhotoFile(file);
      if (why) {
        throw new Error(why);
      }
      return await loopClient.catalog.addPhoto({
        file: {
          dataBase64: await readBase64(file),
          name: file.name,
          type: file.type,
        },
        id: item.id,
        slug,
      });
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (photoId: string) =>
      loopClient.catalog.removePhoto({ id: item.id, photoId, slug }),
    onSuccess: refresh,
  });
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const [file] = e.target.files ?? [];
    e.target.value = "";
    if (file) {
      add.mutate(file);
    }
  };
  return (
    <section
      aria-label="Photos"
      className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border"
    >
      <div className="flex items-center gap-2">
        <h3 className="text-label flex-1 font-semibold">Photos</h3>
        <span className="text-caption text-muted-foreground">
          {item.photos.length} of {MAX_PHOTOS}
        </span>
      </div>
      {item.photos.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {item.photos.map((photoId, i) => (
            <li className="flex flex-col items-center gap-1" key={photoId}>
              <img
                alt={`${item.name}, ${i + 1} of ${item.photos.length}`}
                className="rounded-control size-24 object-cover"
                src={item.photoUrls[i]}
              />
              <Button
                aria-label={`Remove photo ${i + 1} of ${item.name}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(photoId)}
                size="sm"
                variant="ghost"
              >
                <Trash2 />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">No photos yet.</p>
      )}
      <input
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Add a photo"
        className="sr-only"
        onChange={onPick}
        ref={input}
        type="file"
      />
      <div>
        <Button
          disabled={add.isPending || item.photos.length >= MAX_PHOTOS}
          onClick={() => input.current?.click()}
          variant="outline"
        >
          <ImageUp />
          Add photo
        </Button>
      </div>
      <p className="text-caption text-muted-foreground">
        PNG, JPEG, WebP or GIF, up to 5 MB each.
      </p>
      {add.error ? <ErrorLine error={add.error} /> : null}
      {remove.error ? <ErrorLine error={remove.error} /> : null}
    </section>
  );
}
