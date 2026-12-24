import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";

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