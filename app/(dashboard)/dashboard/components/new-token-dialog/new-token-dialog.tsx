"use client";

import { getActionErrorMessage } from "@/lib/user-error";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/components/ui/use-toast";
import { createValidatorToken } from "@/lib/actions";
import { Dices, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

const formSchema = z.object({
  notes: z.string().max(200, "No puede exceder los 200 caracteres").optional(),
});

const TOKEN_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@!";
const TOKEN_LENGTH = 8;

/**
 * Validator token (grants access to the door app): cryptographically random
 * (Web Crypto), with rejection sampling so every character is equally likely.
 */
function generateRandomCode() {
  const limit = 256 - (256 % TOKEN_CHARACTERS.length);
  let result = "";
  while (result.length < TOKEN_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(TOKEN_LENGTH * 2));
    for (const byte of bytes) {
      if (byte < limit && result.length < TOKEN_LENGTH) {
        result += TOKEN_CHARACTERS[byte % TOKEN_CHARACTERS.length];
      }
    }
  }
  return result;
}

export default function NewTokenDialog({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState<boolean>(false);
  const [randomCode, setRandomCode] = useState<string>("");
  const { toast } = useToast();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      notes: "",
    },
  });

  function handleOpenChange(nextOpen: boolean) {
    // Fresh code and form on every open: `token` is unique, so reusing the
    // previous code would make the next creation fail.
    if (nextOpen) {
      setRandomCode(generateRandomCode());
      form.reset();
    }
    setOpen(nextOpen);
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      await createValidatorToken({
        token: randomCode,
        notes: values.notes || "",
        eventId,
      });
      toast({
        title: "Token de validación creado",
      });
      setOpen(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error creando el Token de validación",
        description: getActionErrorMessage(error, undefined),
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-2 h-4 w-4" />
          Nuevo Token
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Nuevo token</DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-4">
          <div className="text-2xl font-bold">{randomCode}</div>
          <Button
            type="button"
            variant="outline"
            size={"sm"}
            onClick={() => setRandomCode(generateRandomCode())}
          >
            <Dices />
          </Button>
        </div>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-8 w-full"
          >
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Etiqueta</FormLabel>
                  <FormControl>
                    <Input placeholder="Ej: Puerta 1" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Separator />
            <DialogFooter>
              <Button type="submit" className="w-full">
                Crear Token
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
