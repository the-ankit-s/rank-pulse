"use client";

import { Calculator, FileUp, KeyRound, Link2 } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GenericCalculatorForm } from "./generic-calculator-form";
import { HtmlUploadForm } from "./html-upload-form";
import { RollLoginForm } from "./roll-login-form";
import { UrlSubmissionForm } from "./url-submission-form";

export function SubmissionHub() {
  const [activeTab, setActiveTab] = useState("url");

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <Card>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="url" className="gap-1.5">
              <Link2 className="h-3.5 w-3.5" />
              Answer-Key URL
            </TabsTrigger>
            <TabsTrigger value="upload" className="gap-1.5">
              <FileUp className="h-3.5 w-3.5" />
              .html Upload (2 MB)
            </TabsTrigger>
            <TabsTrigger value="login" className="gap-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              Roll Login
            </TabsTrigger>
            <TabsTrigger value="calc" className="gap-1.5">
              <Calculator className="h-3.5 w-3.5" />
              Generic Calculator
            </TabsTrigger>
          </TabsList>

          <TabsContent value="url">
            <UrlSubmissionForm
              onSwitchToUpload={() => setActiveTab("upload")}
            />
          </TabsContent>
          <TabsContent value="upload">
            <HtmlUploadForm />
          </TabsContent>
          <TabsContent value="login">
            <RollLoginForm />
          </TabsContent>
          <TabsContent value="calc">
            <GenericCalculatorForm />
          </TabsContent>
        </Tabs>
      </Card>
    </motion.div>
  );
}
