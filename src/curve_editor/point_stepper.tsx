import type { ReactNode } from "react";
import { StepperButton } from "../fancy_inputs/stepper_button/stepper_button.tsx";
import { MinusIcon, PlusIcon } from "../utils/icons/app_icons.tsx";
import { takeFocus } from "../utils/take_focus.ts";
import "./point_stepper_phone.css";

interface PointStepperProps {
    downLabel: string;
    upLabel: string;
    isDisabled?: boolean;
    onStep: (steps: 1 | -1) => void;
    /**
     * The field between the buttons.
     */
    children: ReactNode;
}

/**
 * The phone's − and + around a point's field, as a finger hides the point it drags.
 */
export function PointStepper({
    downLabel,
    upLabel,
    isDisabled = false,
    onStep,
    children
}: PointStepperProps) {
    return (
        <div
            className="point_stepper"
            onPointerDownCapture={({ target }) => {
                // The buttons step from the typed value
                const button =
                    target instanceof Element ? target.closest("button") : null;
                if (button) {
                    takeFocus(button);
                }
            }}
        >
            <StepperButton
                label={downLabel}
                steps={-1}
                isDisabled={isDisabled}
                onStep={() => onStep(-1)}
            >
                <MinusIcon />
            </StepperButton>
            {children}
            <StepperButton
                label={upLabel}
                steps={1}
                isDisabled={isDisabled}
                onStep={() => onStep(1)}
            >
                <PlusIcon />
            </StepperButton>
        </div>
    );
}
