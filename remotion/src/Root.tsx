import React from "react";
import { Composition } from "remotion";
import { DeleteReel } from "./DeleteReel";
import { HackerReel, TrainReel, VendingReel } from "./Day2Reels";
import { PhoneListeningReel } from "./PhoneListeningReel";
import { TrainLateReel } from "./TrainLateReel";
import { FPS, TOTAL_FRAMES } from "./theme";
import { HACKER_TOTAL, TRAIN_TOTAL, VENDING_TOTAL } from "./day2-data";
import { PHONE_TOTAL } from "./phone-listening-data";
import { TRAINLATE_TOTAL } from "./train-late-data";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="DeleteReel"
        component={DeleteReel}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={720}
        height={1280}
      />
      <Composition
        id="HackerReel"
        component={HackerReel}
        durationInFrames={HACKER_TOTAL}
        fps={FPS}
        width={720}
        height={1280}
      />
      <Composition
        id="TrainReel"
        component={TrainReel}
        durationInFrames={TRAIN_TOTAL}
        fps={FPS}
        width={720}
        height={1280}
      />
      <Composition
        id="VendingReel"
        component={VendingReel}
        durationInFrames={VENDING_TOTAL}
        fps={FPS}
        width={720}
        height={1280}
      />
      <Composition
        id="PhoneListeningReel"
        component={PhoneListeningReel}
        durationInFrames={PHONE_TOTAL}
        fps={FPS}
        width={720}
        height={1280}
      />
      <Composition
        id="TrainLateReel"
        component={TrainLateReel}
        durationInFrames={TRAINLATE_TOTAL}
        fps={FPS}
        width={720}
        height={1280}
      />
    </>
  );
};
