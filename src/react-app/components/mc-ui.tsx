import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "tertiary" | "normal";

export function McButton({
	variant = "normal",
	type = "button",
	className = "",
	...rest
}: ComponentProps<"button"> & { variant?: Variant }) {
	return (
		<button
			type={type}
			className={`mcx-btn mcx-btn--${variant} ${className}`.trim()}
			{...rest}
		/>
	);
}

export function McCard({
	title,
	footer,
	children,
	className = "",
}: {
	title?: ReactNode;
	footer?: ReactNode;
	children: ReactNode;
	className?: string;
}) {
	return (
		<section className={`mcx-card ${className}`.trim()}>
			{title && <div className="mcx-card__head">{title}</div>}
			<div className="mcx-card__body">{children}</div>
			{footer && <div className="mcx-card__foot">{footer}</div>}
		</section>
	);
}

export function McField({
	label,
	hint,
	error,
	id,
	className = "",
	...rest
}: ComponentProps<"input"> & { label: string; hint?: string; error?: string }) {
	const auto = useId();
	const inputId = id ?? auto;
	const noteId = `${inputId}-note`;
	const note = error ?? hint;
	return (
		<div className={`mcx-field${error ? " mcx-field--error" : ""} ${className}`.trim()}>
			<label className="mcx-field__label" htmlFor={inputId}>
				{label}
			</label>
			<input
				id={inputId}
				className="mcx-input"
				aria-invalid={error ? true : undefined}
				aria-describedby={note ? noteId : undefined}
				{...rest}
			/>
			{note && (
				<span id={noteId} className={error ? "mcx-field__error" : "mcx-field__hint"}>
					{note}
				</span>
			)}
		</div>
	);
}

type Tone = "info" | "success" | "warning" | "error";

export function McAlert({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
	return (
		<div className={`mcx-alert mcx-alert--${tone}`} role={tone === "error" ? "alert" : "status"}>
			{children}
		</div>
	);
}

export function McModal({
	open,
	title,
	onClose,
	children,
	footer,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const headRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (open && !dialog.open) {
			const { scrollX, scrollY } = window;
			headRef.current?.setAttribute("autofocus", "");
			dialog.showModal();
			headRef.current?.focus({ preventScroll: true });
			if (bodyRef.current) bodyRef.current.scrollTop = 0;
			if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
				window.scrollTo(scrollX, scrollY);
			}
		}
		if (!open && dialog.open) dialog.close();
	}, [open]);

	return (
		<dialog
			ref={ref}
			className="mcx-card mcx-modal"
			aria-label={title}
			onClose={onClose}
			onClick={(e) => {
				// A click on the dark area outside the box closes the modal.
				if (e.target === ref.current) onClose();
			}}
		>
			<div ref={headRef} tabIndex={-1} className="mcx-card__head">
				{title}
			</div>
			<div ref={bodyRef} className="mcx-card__body">
				{children}
			</div>
			{footer && <div className="mcx-card__foot">{footer}</div>}
		</dialog>
	);
}

export function McPixelButton({
	size = "md",
	active = false,
	highlight = false,
	danger = false,
	type = "button",
	className = "",
	...rest
}: ComponentProps<"button"> & {
	size?: "md" | "sm" | "xs";
	active?: boolean;
	highlight?: boolean;
	danger?: boolean;
}) {
	const classes = [
		"btn-primary",
		size !== "md" && `btn-primary--${size}`,
		active && "is-active",
		highlight && "btn-primary--highlight",
		danger && "btn-primary--danger",
		className,
	]
		.filter(Boolean)
		.join(" ");
	return <button type={type} className={classes} {...rest} />;
}